<script lang="ts">
  import { Dialog } from "bits-ui";
  import { ExternalLink, Loader2, Plus, Sparkles, X } from "lucide-svelte";
  import { Pane, PaneGroup, PaneResizer } from "paneforge";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import Textarea from "../components/ui/Textarea.svelte";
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
  import { cn } from "../lib/cn";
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

<div class="space-y-8">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
    <div class="space-y-1.5">
      <h1 class="font-editorial text-[28px] font-normal leading-[1.18] tracking-[-0.015em] text-ink">
        Visual Lab
      </h1>
      <p class="text-sm text-muted">
        Editorial graphics, diagrams, and design decisions via native CLIs without Chromium overhead.
      </p>
    </div>

    <Button variant="default" onclick={() => (decisionDrawerOpen = true)}>
      <Plus class="h-3.5 w-3.5" strokeWidth={1.75} />
      <span>Log Decision</span>
    </Button>
  </header>

  <section class="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
      <span class="text-xs font-medium text-muted">Native toolbelt</span>
      {#each visibleTools as t (t.name)}
        <div class="inline-flex items-center gap-2 text-xs" title={t.path || "not installed"}>
          <span class="font-code text-ink">{t.name}</span>
          <Badge variant={!toolsOffline && t.installed ? "ok" : "muted"}>
            {toolsOffline ? "offline" : t.installed ? "installed" : "missing"}
          </Badge>
        </div>
      {/each}
    </div>
    {#if renderResult?.source_path}
      <a
        href={obsidianUrl(renderResult.source_path)}
        class="inline-flex items-center gap-1.5 text-xs text-accent-ink hover:underline"
      >
        <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span>Open source in Obsidian</span>
      </a>
    {/if}
  </section>

  <section class="space-y-4">
    <PaneGroup
      direction="horizontal"
      autoSaveId="taku-visual-panes"
      class="min-h-[440px] border-t border-b border-rule"
    >
      <Pane defaultSize={46} minSize={32} class="flex min-w-0 flex-col bg-surface pr-5 py-5 pl-1">
        <form onsubmit={(e) => void handleRender(e)} class="flex h-full flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
              {#each VISUAL_TOOLS as t (t)}
                <button
                  type="button"
                  onclick={() => (tool = t)}
                  class={cn(
                    "cursor-pointer rounded-[4px] px-2.5 py-1 font-code text-xs transition-[background-color,color] duration-120",
                    tool === t
                      ? "bg-surface font-medium text-ink shadow-[var(--shadow-control)]"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {t}
                </button>
              {/each}
            </div>

            <Input
              type="text"
              surface="sunken"
              bind:value={project}
              placeholder="project"
              aria-label="Project slug"
              class="h-8 w-28 font-code text-xs"
            />
            <Input
              type="text"
              surface="sunken"
              bind:value={name}
              placeholder="asset name"
              aria-label="Asset name"
              class="h-8 w-36 font-code text-xs"
            />
          </div>

          <Textarea
            rows={12}
            surface="sunken"
            bind:value={source}
            aria-label="Visual source"
            class="min-h-[260px] flex-1 font-code text-xs leading-relaxed"
          />

          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button type="submit" variant="accent" loading={rendering}>
              {#if rendering}
                <Loader2 class="h-3.5 w-3.5 animate-spin" />
              {:else}
                <Sparkles class="h-3.5 w-3.5" strokeWidth={1.75} />
              {/if}
              <span>{rendering ? "Rendering..." : "Render / Save Source"}</span>
            </Button>
            {#if renderResult}
              <span class="truncate font-code text-[11px] text-muted">
                {renderResult.output_path || renderResult.source_path}
              </span>
            {/if}
          </div>
        </form>
      </Pane>

      <PaneResizer class="taku-resizer" />

      <Pane defaultSize={54} minSize={34} class="canvas-dots flex min-w-0 flex-col">
        <div class="flex items-center justify-between border-b border-rule bg-canvas/85 px-4 py-2 font-code text-[11px] text-muted">
          <span>Live visual canvas</span>
          <span class="truncate">{previewLabel || (inlineSvg ? "inline svg" : "ready")}</span>
        </div>

        <div class="flex flex-1 items-center justify-center overflow-auto p-6">
          {#if inlineSvg}
            <div class="max-w-full rounded-[var(--radius-panel)] border border-rule bg-surface p-4 shadow-[var(--shadow-panel)]">
              {@html inlineSvg}
            </div>
          {:else if previewSrc}
            <img
              src={previewSrc}
              alt={previewLabel || "Rendered visual preview"}
              class="max-h-[360px] max-w-full rounded-[var(--radius-panel)] border border-rule bg-surface object-contain p-3 shadow-[var(--shadow-panel)]"
            />
          {:else}
            <svg
              viewBox="0 0 420 180"
              class="h-48 w-full max-w-lg"
              role="img"
              aria-label="Taku local-first architecture blueprint"
            >
              <rect
                x="14"
                y="56"
                width="108"
                height="64"
                rx="6"
                fill="var(--surface)"
                stroke="var(--rule-strong)"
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
                rx="6"
                fill="var(--surface)"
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
                rx="6"
                fill="var(--surface)"
                stroke="var(--rule-strong)"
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
      </Pane>
    </PaneGroup>

    {#if imageAssets.length > 0}
      <div class="flex gap-3 overflow-x-auto pb-1">
        {#each imageAssets as asset (asset.path)}
          <button
            type="button"
            onclick={() => {
              previewSrc = mediaFileUrl(asset.project, asset.filename);
              previewLabel = `${asset.project}/${asset.filename}`;
            }}
            class={cn(
              "flex h-20 w-36 shrink-0 cursor-pointer flex-col justify-between rounded-[var(--radius-panel)] border bg-surface p-2 text-left transition-[border-color,background-color] duration-120 hover:bg-raised",
              previewLabel === `${asset.project}/${asset.filename}`
                ? "border-accent shadow-[var(--shadow-control)]"
                : "border-rule",
            )}
          >
            <img
              src={mediaFileUrl(asset.project, asset.filename)}
              alt={asset.filename}
              class="h-11 w-full object-contain"
            />
            <span class="truncate font-code text-[10px] text-muted">
              {asset.filename}
            </span>
          </button>
        {/each}
      </div>
    {/if}
  </section>

  <section class="space-y-4 pt-2">
    <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Design Decisions</h2>
    {#if decisions.length > 0}
      <ul class="divide-y divide-rule border-t border-b border-rule">
        {#each decisions as d (d.slug)}
          <li class="flex flex-col gap-2 px-1.5 py-4 transition-colors duration-100 hover:bg-surface/65 sm:flex-row sm:items-baseline sm:justify-between">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-baseline gap-2.5">
                <h3 class="font-editorial text-lg font-normal text-ink">{d.title || d.slug}</h3>
                {#if d.chosen}
                  <Badge variant="accent">{d.chosen}</Badge>
                {/if}
              </div>
              {#if d.body}
                <p class="max-w-[68ch] text-sm leading-relaxed text-ink-2">{d.body}</p>
              {/if}
            </div>
            <div class="flex shrink-0 items-center gap-3 font-code text-[11px] text-muted">
              <span>{d.project}</span>
              {#if d.date}
                <span class="tabular-nums">{d.date}</span>
              {/if}
              <a
                href={obsidianUrl(d.path || `decisions/${d.slug}.md`)}
                class="inline-flex items-center gap-1 text-accent-ink hover:underline"
              >
                <ExternalLink class="h-3 w-3 shrink-0" strokeWidth={1.75} />
                <span>Obsidian</span>
              </a>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-4">
        <p class="text-sm text-muted">
          {toolsOffline
            ? "Start taku-backend to load design decisions."
            : "No design decisions logged yet."}
        </p>
        <Button variant="ghost" size="sm" onclick={() => (decisionDrawerOpen = true)}>
          <Plus class="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Log Decision</span>
        </Button>
      </div>
    {/if}
  </section>
</div>

<Dialog.Root bind:open={decisionDrawerOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <Dialog.Title class="font-editorial text-xl font-normal tracking-[-0.01em] text-ink">
          Log design decision
        </Dialog.Title>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-120 hover:bg-raised hover:text-ink"
          aria-label="Close drawer"
        >
          <X class="h-4 w-4" strokeWidth={1.75} />
        </Dialog.Close>
      </div>

      <form
        onsubmit={(e) => void handleCreateDecision(e)}
        class="flex-1 space-y-5 overflow-y-auto px-6 py-5"
      >
        <Dialog.Description class="text-sm leading-relaxed text-muted">
          Saved as a plain Markdown note under StudioVault decisions and indexed in FTS5.
        </Dialog.Description>

        <div class="space-y-1.5">
          <label for="dec-title" class="text-xs font-medium text-ink-2">Decision title</label>
          <Input
            id="dec-title"
            type="text"
            required
            surface="sunken"
            bind:value={decTitle}
            placeholder="Use D2 for architecture diagrams"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label for="dec-project" class="text-xs font-medium text-ink-2">Project</label>
            <Input
              id="dec-project"
              type="text"
              surface="sunken"
              bind:value={decProject}
              class="font-code text-xs"
            />
          </div>
          <div class="space-y-1.5">
            <label for="dec-chosen" class="text-xs font-medium text-ink-2">Chosen option</label>
            <Input
              id="dec-chosen"
              type="text"
              surface="sunken"
              bind:value={decChosen}
              placeholder="d2"
              class="font-code text-xs"
            />
          </div>
        </div>

        <div class="space-y-1.5">
          <label for="dec-body" class="text-xs font-medium text-ink-2">Context and trade-offs</label>
          <Textarea
            id="dec-body"
            rows={5}
            surface="sunken"
            bind:value={decBody}
            placeholder="Why this option won and what it trades away..."
          />
        </div>

        <Button type="submit" variant="accent" loading={savingDec}>
          {#if savingDec}
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
          {/if}
          <span>{savingDec ? "Saving..." : "Save Decision"}</span>
        </Button>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
