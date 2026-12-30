<script lang="ts">
  import { Dialog } from "bits-ui";
  import { ArrowUpRight, Plus, Sparkles, X } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import {
    type DecisionRecord,
    type MediaAsset,
    type ToolStatus,
    type VisualRenderResult,
    type VisualTool,
    createDecision,
    fetchDecisions,
    fetchMedia,
    fetchToolsStatus,
    mediaFileUrl,
    mediaFileUrlFromPath,
    renderVisual,
    slugifyTitle,
  } from "../lib/api";
  import { obsidianUrl } from "../lib/obsidian";

  const VISUAL_TOOLS: readonly VisualTool[] = ["d2", "typst", "freeze", "takumi"];
  const CORE_CLIS = ["takumi", "typst", "d2", "freeze", "qmd"];

  const STARTER_D2 = `vault: ~/StudioVault (Markdown + YAML)
engine: Taku Blood API (127.0.0.1:4177)
ui: Svelte 5 Atelier

ui -> engine: HTTP /api
engine -> vault: Read / Write + FTS5`;

  function isImage(filename: string): boolean {
    return /\.(svg|png|jpe?g|webp|gif)$/i.test(filename);
  }

  let tools = $state<ToolStatus[]>([]);
  let toolsOffline = $state(false);

  let tool = $state<VisualTool>("d2");
  let project = $state("taku");
  let name = $state("architecture");
  let source = $state(STARTER_D2);
  let rendering = $state(false);
  let renderResult = $state<VisualRenderResult | null>(null);
  let previewSrc = $state<string | null>(null);
  let previewLabel = $state("");

  let assets = $state<MediaAsset[]>([]);
  let decisions = $state<DecisionRecord[]>([]);
  let decisionDrawerOpen = $state(false);
  let decTitle = $state("");
  let decProject = $state("taku");
  let decChosen = $state("");
  let decBody = $state("");
  let savingDec = $state(false);

  async function loadVisual() {
    const [toolsRes, decRes, mediaRes] = await Promise.all([
      fetchToolsStatus(),
      fetchDecisions(),
      fetchMedia(),
    ]);
    if (toolsRes.ok) {
      tools = toolsRes.data;
      toolsOffline = false;
    } else if (toolsRes.offline) {
      toolsOffline = true;
    }
    if (decRes.ok) decisions = decRes.data;
    if (mediaRes.ok) {
      assets = mediaRes.data;
      if (!previewSrc) {
        const firstImg = mediaRes.data.find((a) => isImage(a.filename));
        if (firstImg) {
          previewSrc = mediaFileUrl(firstImg.project, firstImg.filename);
          previewLabel = `${firstImg.project}/${firstImg.filename}`;
        }
      }
    }
  }

  $effect(() => {
    void loadVisual();
  });

  const visibleTools = $derived.by(() => {
    if (tools.length > 0) {
      return tools.filter((t) => CORE_CLIS.includes(t.name.toLowerCase()));
    }
    return CORE_CLIS.map((n) => ({ name: n, category: "cli", installed: false, path: "" }));
  });

  const imageAssets = $derived(assets.filter((a) => isImage(a.filename)));

  const inlineSvg = $derived.by(() => {
    const trimmed = source.trim();
    return trimmed.startsWith("<svg") && trimmed.endsWith("</svg>") ? trimmed : null;
  });

  async function handleRender(e: SubmitEvent) {
    e.preventDefault();
    if (rendering) return;
    rendering = true;
    const res = await renderVisual({
      tool,
      project: slugifyTitle(project),
      name: slugifyTitle(name),
      source,
    });
    rendering = false;

    if (res.ok) {
      renderResult = res.data;
      toast.success(res.data.note || `Visual ${res.data.status}`);
      if (res.data.output_path) {
        const url = mediaFileUrlFromPath(res.data.output_path);
        if (url && isImage(res.data.output_path)) {
          previewSrc = `${url}?t=${Date.now()}`;
          previewLabel = res.data.output_path;
        }
      }
      await loadVisual();
      return;
    }
    renderResult = null;
    if (res.offline) {
      toast.info("Backend offline. Start taku-backend to render visuals.");
      return;
    }
    toast.error(`Render failed (${res.status})`);
  }

  async function handleCreateDecision(e: SubmitEvent) {
    e.preventDefault();
    if (savingDec || !decTitle.trim()) return;
    savingDec = true;
    const res = await createDecision({
      title: decTitle.trim(),
      project: slugifyTitle(decProject || "taku"),
      chosen: decChosen.trim() || "Accepted",
      body: decBody.trim(),
    });
    savingDec = false;

    if (res.ok) {
      decTitle = "";
      decChosen = "";
      decBody = "";
      decisionDrawerOpen = false;
      toast.success(`Logged ${res.data.path || res.data.slug}`);
      await loadVisual();
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Save failed (${res.status})`);
  }
</script>

<div class="space-y-10">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b hairline pb-6">
    <div class="space-y-2">
      <div class="text-xs text-[var(--muted)]">Visual Lab</div>
      <h1 class="font-editorial text-3xl font-normal">
        Editorial graphics, diagrams, and design decisions.
      </h1>
      <p class="text-sm text-[var(--muted)]">
        Lightweight native CLIs without Chromium overhead.
      </p>
    </div>

    <Button onclick={() => (decisionDrawerOpen = true)}>
      <Plus class="h-3.5 w-3.5" />
      <span>Design Decisions</span>
    </Button>
  </header>

  <section class="space-y-3">
    <div class="flex items-baseline justify-between">
      <h2 class="text-sm font-medium text-[var(--ink)]">Native toolbelt</h2>
      {#if toolsOffline}
        <span class="font-code text-[11px] text-[var(--muted)]">offline preview</span>
      {/if}
    </div>
    <div class="flex flex-wrap gap-2">
      {#each visibleTools as t (t.name)}
        <div
          class="inline-flex items-center gap-2 rounded-sm border hairline px-3 py-1.5 text-xs"
          style="background: var(--surface);"
          title={t.path || "not installed"}
        >
          <span class="font-code">{t.name}</span>
          <Badge variant={!toolsOffline && t.installed ? "accent" : "muted"}>
            {toolsOffline ? "offline" : t.installed ? "installed" : "missing"}
          </Badge>
        </div>
      {/each}
    </div>
  </section>

  <section class="space-y-4 border-t hairline pt-8">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-sm font-medium text-[var(--ink)]">Diagram and card workbench</h2>
      {#if renderResult?.source_path}
        <a
          href={obsidianUrl(renderResult.source_path)}
          class="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
        >
          <span>Open source in Obsidian</span>
          <ArrowUpRight class="h-3.5 w-3.5" />
        </a>
      {/if}
    </div>

    <div class="grid gap-6 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
      <form onsubmit={(e) => void handleRender(e)} class="space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          <div
            class="inline-flex gap-1 rounded-sm border hairline p-0.5"
            style="background: var(--surface);"
          >
            {#each VISUAL_TOOLS as t (t)}
              <button
                type="button"
                onclick={() => (tool = t)}
                class="rounded-sm px-2.5 py-1 font-code text-xs transition-colors cursor-pointer"
                style:background={tool === t ? "var(--surface-raised)" : "transparent"}
                style:color={tool === t ? "var(--ink)" : "var(--muted)"}
              >
                {t}
              </button>
            {/each}
          </div>
          <input
            type="text"
            bind:value={project}
            placeholder="project"
            aria-label="Project slug"
            class="w-28 rounded-sm border hairline px-2.5 py-1.5 font-code text-xs focus:outline-none"
            style="background: var(--surface); color: var(--ink);"
          />
          <input
            type="text"
            bind:value={name}
            placeholder="asset name"
            aria-label="Asset name"
            class="w-36 rounded-sm border hairline px-2.5 py-1.5 font-code text-xs focus:outline-none"
            style="background: var(--surface); color: var(--ink);"
          />
        </div>

        <textarea
          rows={9}
          bind:value={source}
          aria-label="Visual source"
          class="w-full rounded-sm border hairline p-3.5 font-code text-xs leading-relaxed focus:outline-none"
          style="background: var(--surface); color: var(--ink);"
        ></textarea>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <Button type="submit" variant="primary" disabled={rendering}>
            <Sparkles class="h-3.5 w-3.5" />
            <span>{rendering ? "Rendering..." : "Render / Save Source"}</span>
          </Button>
          {#if renderResult}
            <span class="font-code text-[11px] text-[var(--muted)]">
              {renderResult.output_path || renderResult.source_path}
            </span>
          {/if}
        </div>
      </form>

      <div
        class="flex min-h-[280px] flex-col rounded-sm border hairline p-4"
        style="background: var(--surface);"
      >
        <div class="mb-3 flex items-center justify-between font-code text-[11px] text-[var(--muted)]">
          <span>Live visual canvas</span>
          <span class="truncate">{previewLabel || (inlineSvg ? "inline svg" : "ready")}</span>
        </div>
        <div class="flex flex-1 items-center justify-center overflow-auto p-3">
          {#if inlineSvg}
            <div class="max-w-full">{@html inlineSvg}</div>
          {:else if previewSrc}
            <img
              src={previewSrc}
              alt={previewLabel || "Rendered visual preview"}
              class="max-h-72 max-w-full object-contain"
            />
          {:else}
            <svg
              viewBox="0 0 420 180"
              class="h-44 w-full max-w-md"
              role="img"
              aria-label="Taku local-first architecture blueprint"
            >
              <rect
                x="14"
                y="56"
                width="108"
                height="64"
                rx="3"
                fill="var(--bg)"
                stroke="var(--rule)"
                stroke-width="1.5"
              />
              <text x="68" y="84" text-anchor="middle" fill="var(--ink)" font-size="11">
                Svelte 5 UI
              </text>
              <text x="68" y="102" text-anchor="middle" fill="var(--muted)" font-size="9">
                Atelier :5173
              </text>

              <line x1="122" y1="88" x2="156" y2="88" stroke="var(--accent)" stroke-width="1.5" />

              <rect
                x="156"
                y="56"
                width="108"
                height="64"
                rx="3"
                fill="var(--bg)"
                stroke="var(--accent)"
                stroke-width="1.5"
              />
              <text x="210" y="84" text-anchor="middle" fill="var(--ink)" font-size="11">
                Blood Engine
              </text>
              <text x="210" y="102" text-anchor="middle" fill="var(--muted)" font-size="9">
                HTTP + MCP :4177
              </text>

              <line x1="264" y1="88" x2="298" y2="88" stroke="var(--accent)" stroke-width="1.5" />

              <rect
                x="298"
                y="56"
                width="108"
                height="64"
                rx="3"
                fill="var(--bg)"
                stroke="var(--rule)"
                stroke-width="1.5"
              />
              <text x="352" y="84" text-anchor="middle" fill="var(--ink)" font-size="11">
                StudioVault
              </text>
              <text x="352" y="102" text-anchor="middle" fill="var(--muted)" font-size="9">
                Markdown + FTS5
              </text>
            </svg>
          {/if}
        </div>
      </div>
    </div>

    {#if imageAssets.length > 0}
      <div class="flex gap-3 overflow-x-auto pt-2">
        {#each imageAssets as asset (asset.path)}
          <button
            type="button"
            onclick={() => {
              previewSrc = mediaFileUrl(asset.project, asset.filename);
              previewLabel = `${asset.project}/${asset.filename}`;
            }}
            class="flex w-36 shrink-0 flex-col gap-1.5 rounded-sm border hairline p-2 text-left transition-colors hover:bg-[var(--surface-raised)] cursor-pointer"
            style="background: var(--surface);"
          >
            <img
              src={mediaFileUrl(asset.project, asset.filename)}
              alt={asset.filename}
              class="h-16 w-full object-contain"
            />
            <span class="truncate font-code text-[10px] text-[var(--muted)]">
              {asset.filename}
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </section>

  <section class="space-y-4 border-t hairline pt-8">
    <h2 class="text-sm font-medium text-[var(--ink)]">Design Decisions</h2>
    {#if decisions.length > 0}
      <ul class="divide-y hairline border-t border-b hairline">
        {#each decisions as d (d.slug)}
          <li class="flex flex-col gap-1.5 py-4 sm:flex-row sm:items-baseline sm:justify-between">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-baseline gap-2.5">
                <h3 class="font-editorial text-lg font-normal">{d.title || d.slug}</h3>
                {#if d.chosen}
                  <Badge variant="accent">{d.chosen}</Badge>
                {/if}
              </div>
              {#if d.body}
                <p class="text-sm leading-relaxed text-[var(--muted)]">{d.body}</p>
              {/if}
            </div>
            <div class="flex shrink-0 items-center gap-3 font-code text-[11px] text-[var(--muted)]">
              <span>{d.project}</span>
              {#if d.date}
                <span>{d.date}</span>
              {/if}
              <a
                href={obsidianUrl(d.path || `decisions/${d.slug}.md`)}
                class="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
              >
                <span>Obsidian</span>
                <ArrowUpRight class="h-3 w-3" />
              </a>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="border-t border-b hairline py-4 text-sm text-[var(--muted)]">
        {toolsOffline
          ? "Start taku-backend to load design decisions."
          : "No design decisions logged yet."}
      </p>
    {/if}
  </section>
</div>

<Dialog.Root bind:open={decisionDrawerOpen}>
  <Dialog.Portal>
    <Dialog.Overlay
      class="fixed inset-0 z-50 transition-opacity"
      style="background: var(--scrim);"
    />
    <Dialog.Content
      class="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l hairline shadow-xl"
      style="background: var(--bg); color: var(--ink);"
    >
      <div class="flex items-center justify-between border-b hairline px-6 py-4">
        <Dialog.Title class="font-editorial text-xl font-normal">
          Log design decision
        </Dialog.Title>
        <Dialog.Close
          class="rounded-sm p-1 text-[var(--muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--ink)] cursor-pointer"
          aria-label="Close drawer"
        >
          <X class="h-4 w-4" />
        </Dialog.Close>
      </div>

      <form onsubmit={(e) => void handleCreateDecision(e)} class="flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <Dialog.Description class="text-sm text-[var(--muted)]">
          Saved as a plain Markdown note under StudioVault decisions and indexed in FTS5.
        </Dialog.Description>

        <div class="space-y-1.5">
          <label for="dec-title" class="text-xs text-[var(--muted)]">Decision title</label>
          <input
            id="dec-title"
            type="text"
            required
            bind:value={decTitle}
            placeholder="Use D2 for architecture diagrams"
            class="w-full rounded-sm border hairline px-3 py-2 text-sm focus:outline-none"
            style="background: var(--surface); color: var(--ink);"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label for="dec-project" class="text-xs text-[var(--muted)]">Project</label>
            <input
              id="dec-project"
              type="text"
              bind:value={decProject}
              class="w-full rounded-sm border hairline px-3 py-2 font-code text-xs focus:outline-none"
              style="background: var(--surface); color: var(--ink);"
            />
          </div>
          <div class="space-y-1.5">
            <label for="dec-chosen" class="text-xs text-[var(--muted)]">Chosen option</label>
            <input
              id="dec-chosen"
              type="text"
              bind:value={decChosen}
              placeholder="d2"
              class="w-full rounded-sm border hairline px-3 py-2 font-code text-xs focus:outline-none"
              style="background: var(--surface); color: var(--ink);"
            />
          </div>
        </div>

        <div class="space-y-1.5">
          <label for="dec-body" class="text-xs text-[var(--muted)]">Context and trade-offs</label>
          <textarea
            id="dec-body"
            rows={5}
            bind:value={decBody}
            placeholder="Why this option won and what it trades away..."
            class="w-full rounded-sm border hairline px-3 py-2 text-sm focus:outline-none"
            style="background: var(--surface); color: var(--ink);"
          ></textarea>
        </div>

        <Button type="submit" variant="primary" disabled={savingDec}>
          {savingDec ? "Saving..." : "Save Decision"}
        </Button>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
