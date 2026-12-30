<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Tabs } from "bits-ui";
  import {
    Check,
    Copy,
    ExternalLink,
    Loader2,
    Plus,
    RefreshCw,
    Save,
    Send,
    Sparkles,
    Trash2,
  } from "lucide-svelte";
  import { Pane, PaneGroup, PaneResizer } from "paneforge";
  import { toast } from "svelte-sonner";
  import MarkdownEditor from "../components/MarkdownEditor.svelte";
  import Button from "../components/ui/Button.svelte";
  import {
    type ContentPlatform,
    type ContentRecord,
    contentRecordToMarkdown,
    deleteContent,
    fetchContent,
    formatCopyBundle,
    queuePublishSite,
    saveContent,
    slugifyTitle,
  } from "../lib/api";
  import { cn } from "../lib/cn";
  import { obsidianUrl } from "../lib/obsidian";
  import { lintLinkedIn, parseFrontmatter, splitXThread } from "../lib/preview";
  import { app } from "../lib/state.svelte";

  let platform = $state<ContentPlatform>("linkedin");
  let filter = $state<"all" | ContentPlatform>("all");
  let drafts = $state<ContentRecord[]>([]);
  let vaultNote = $state("");
  let copied = $state(false);
  let saving = $state(false);
  let deleting = $state(false);
  let queueing = $state(false);
  let liExpanded = $state(false);

  const parsed = $derived(parseFrontmatter(app.studioDraft));
  const cleanBody = $derived(parsed.body.trim());
  const liLint = $derived(lintLinkedIn(parsed.body));
  const xThread = $derived(splitXThread(parsed.body));
  const draftTitle = $derived(String(parsed.frontmatter.title ?? "Untitled"));
  const draftStatus = $derived(String(parsed.frontmatter.status ?? "draft"));
  const draftProject = $derived(String(parsed.frontmatter.project ?? ""));

  function normalizePlatform(value: unknown): ContentPlatform {
    if (value === "x" || value === "reddit" || value === "blog") return value;
    return "linkedin";
  }

  async function loadDrafts(nextFilter: "all" | ContentPlatform) {
    const res = await fetchContent(nextFilter === "all" ? undefined : nextFilter);
    if (res.ok) {
      drafts = res.data;
      vaultNote = res.data.length === 0 ? "No saved drafts yet." : "";
      return;
    }
    if (res.offline) {
      drafts = [];
      vaultNote = "Backend offline. Local editor active.";
      return;
    }
    vaultNote = `Error (${res.status})`;
  }

  $effect(() => {
    void loadDrafts(filter);
  });

  const activeObsidianPath = $derived.by(() => {
    const match = drafts.find((d) => d.id === app.activeDraftId);
    if (match?.path) return match.path;
    const slug = slugifyTitle(String(parsed.frontmatter.slug ?? draftTitle));
    return `content/${normalizePlatform(parsed.frontmatter.platform ?? platform)}/${slug}.md`;
  });

  function selectDraft(item: ContentRecord) {
    app.activeDraftId = item.id;
    app.studioDraft = contentRecordToMarkdown(item);
    platform = normalizePlatform(item.platform);
    liExpanded = false;
  }

  function updateFrontmatterField(key: "title" | "status" | "project", value: string) {
    const escaped = value.replace(/"/g, '\\"');
    const regex = new RegExp(`^(${key}:\\s*).*$`, "m");
    if (regex.test(app.studioDraft)) {
      app.studioDraft = app.studioDraft.replace(regex, `$1"${escaped}"`);
    }
  }

  async function handleSave(): Promise<ContentRecord | null> {
    saving = true;
    const title = draftTitle.trim() || "Untitled draft";
    const fmPlatform = normalizePlatform(parsed.frontmatter.platform ?? platform);
    const slug = slugifyTitle(String(parsed.frontmatter.slug ?? title));

    const res = await saveContent({
      id: app.activeDraftId,
      slug,
      title,
      platform: fmPlatform,
      status: draftStatus.trim() || "draft",
      project: draftProject.trim(),
      body: cleanBody,
    });
    saving = false;

    if (res.ok) {
      app.activeDraftId = res.data.id;
      toast.success(`Saved ${res.data.path || `${res.data.platform}/${res.data.slug}.md`}`);
      await loadDrafts(filter);
      return res.data;
    }
    if (res.offline) {
      toast.info("Backend offline. Start taku-backend to save to vault.");
      return null;
    }
    toast.error(`Save failed (${res.status})`);
    return null;
  }

  async function handleCopyBundle() {
    const text = formatCopyBundle(platform, draftTitle, parsed.body, xThread);
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      toast.success(`Copied ${platform} bundle`);
      setTimeout(() => {
        copied = false;
      }, 1800);
    } catch {
      toast.error("Clipboard unavailable");
    }
  }

  async function handleQueuePublish() {
    if (queueing) return;
    queueing = true;
    let targetId = app.activeDraftId;
    if (!targetId) {
      const saved = await handleSave();
      targetId = saved?.id;
    }
    if (!targetId) {
      queueing = false;
      return;
    }
    const res = await queuePublishSite(targetId);
    queueing = false;

    if (res.ok) {
      toast.success(`Queued for approval (#${String(res.data.approval_id)})`);
      await Promise.all([app.refreshApprovals(), app.refreshHealth()]);
      app.approvalsOpen = true;
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Queue failed (${res.status})`);
  }

  async function handleReload() {
    await loadDrafts(filter);
    if (!app.activeDraftId) {
      toast.info("Reloaded vault drafts");
      return;
    }
    const fresh = drafts.find((d) => d.id === app.activeDraftId);
    if (fresh) {
      app.studioDraft = contentRecordToMarkdown(fresh);
      toast.success(`Reloaded ${fresh.slug}`);
    }
  }

  async function handleDeleteDraft() {
    const id = app.activeDraftId;
    if (!id || deleting) return;
    deleting = true;
    const res = await deleteContent(id);
    deleting = false;
    if (res.ok) {
      toast.success("Deleted draft");
      app.startNewDraft();
      await loadDrafts(filter);
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Delete failed (${res.status})`);
  }
</script>

<div class="flex h-[calc(100vh-5.5rem)] min-h-[560px] flex-col">
  <header class="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
    <div class="flex min-w-0 flex-wrap items-baseline gap-3">
      <h1 class="font-editorial text-[22px] font-normal leading-tight tracking-[-0.015em] text-ink">
        Content Studio
      </h1>
      <span class="truncate font-code text-xs text-muted">{activeObsidianPath}</span>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <a
        href={obsidianUrl(activeObsidianPath)}
        class="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 text-xs font-medium text-muted transition-[background-color,color] duration-120 hover:bg-raised hover:text-ink"
      >
        <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span>Obsidian</span>
      </a>
      <Button variant="ghost" size="sm" onclick={() => app.openAsk(app.studioDraft)}>
        <Sparkles class="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
        <span>Ask</span>
      </Button>
      <Button variant="ghost" size="sm" onclick={() => void handleReload()}>
        <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.75} />
        <span>Reload</span>
      </Button>
      {#if app.activeDraftId}
        <Button
          variant="danger"
          size="sm"
          loading={deleting}
          onclick={() => void handleDeleteDraft()}
        >
          {#if deleting}
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
          {:else}
            <Trash2 class="h-3.5 w-3.5" strokeWidth={1.75} />
          {/if}
          <span>Delete</span>
        </Button>
      {/if}
      <Button variant="default" size="sm" loading={saving} onclick={() => void handleSave()}>
        {#if saving}
          <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {:else}
          <Save class="h-3.5 w-3.5" strokeWidth={1.75} />
        {/if}
        <span>{saving ? "Saving..." : "Save"}</span>
      </Button>
      <Button variant="default" size="sm" onclick={() => void handleCopyBundle()}>
        {#if copied}
          <Check class="h-3.5 w-3.5 text-ok" strokeWidth={2} />
          <span>Copied</span>
        {:else}
          <Copy class="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Copy Bundle</span>
        {/if}
      </Button>
      <Button
        variant="accent"
        size="sm"
        loading={queueing}
        onclick={() => void handleQueuePublish()}
      >
        {#if queueing}
          <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {:else}
          <Send class="h-3.5 w-3.5" strokeWidth={1.75} />
        {/if}
        <span>{queueing ? "Queueing..." : "Queue Publish"}</span>
      </Button>
    </div>
  </header>

  <div class="min-h-0 flex-1 pt-4">
    <PaneGroup
      direction="horizontal"
      autoSaveId="taku-studio-panes"
      class="h-full border-t border-b border-rule"
    >
      <Pane defaultSize={18} minSize={14} maxSize={26} class="flex min-w-0 flex-col bg-surface">
        <div class="flex items-center justify-between border-b border-rule px-3.5 py-2.5">
          <span class="text-xs font-medium text-ink">Vault drafts</span>
          <button
            type="button"
            onclick={() => {
              app.startNewDraft();
              toast.info("Started new draft");
            }}
            class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-control)] px-1.5 py-0.5 text-xs font-medium text-accent-ink transition-colors duration-120 hover:bg-accent-soft"
          >
            <Plus class="h-3 w-3" strokeWidth={2} />
            <span>New</span>
          </button>
        </div>

        <div class="flex flex-wrap gap-1 border-b border-rule px-3 py-2">
          {#each ["all", "linkedin", "x", "reddit", "blog"] as const as tab (tab)}
            <button
              type="button"
              onclick={() => (filter = tab)}
              class={cn(
                "cursor-pointer rounded-[4px] px-2 py-0.5 text-xs transition-[background-color,color] duration-120",
                filter === tab
                  ? "bg-raised font-medium text-ink"
                  : "text-muted hover:bg-raised/60 hover:text-ink",
              )}
            >
              {tab}
            </button>
          {/each}
        </div>

        <div class="flex-1 overflow-y-auto">
          {#if drafts.length > 0}
            <ul class="divide-y divide-rule">
              {#each drafts as item (item.id)}
                <li>
                  <button
                    type="button"
                    onclick={() => selectDraft(item)}
                    class={cn(
                      "relative w-full cursor-pointer px-3.5 py-2.5 text-left transition-colors duration-100",
                      app.activeDraftId === item.id
                        ? "bg-raised text-ink"
                        : "text-muted hover:bg-raised/50 hover:text-ink",
                    )}
                  >
                    {#if app.activeDraftId === item.id}
                      <span
                        class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent"
                        aria-hidden="true"
                      ></span>
                    {/if}
                    <div class="truncate text-xs font-medium">{item.title || item.slug}</div>
                    <div class="mt-1 flex items-center gap-2 font-code text-[10px] text-muted">
                      <span>{item.platform}</span>
                      <span>{item.status}</span>
                    </div>
                  </button>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="px-3.5 py-4 text-xs text-muted">
              {vaultNote || "No drafts."}
            </p>
          {/if}
        </div>
      </Pane>

      <PaneResizer class="taku-resizer" />

      <Pane defaultSize={44} minSize={30} class="flex min-w-0 flex-col bg-surface">
        <div class="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2.5">
          <input
            type="text"
            value={draftTitle}
            onchange={(e) => updateFrontmatterField("title", e.currentTarget.value)}
            placeholder="Draft title"
            aria-label="Draft title"
            class="h-7 min-w-0 flex-1 rounded-[var(--radius-control)] border border-transparent bg-transparent px-2 text-sm font-medium text-ink placeholder:text-muted/75 transition-colors duration-120 hover:bg-sunken/70 focus-visible:bg-canvas"
          />
          <input
            type="text"
            value={draftStatus}
            onchange={(e) => updateFrontmatterField("status", e.currentTarget.value)}
            placeholder="status"
            aria-label="Draft status"
            class="h-7 w-20 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-[11px] text-ink-2 placeholder:text-muted/75"
          />
          <input
            type="text"
            value={draftProject}
            onchange={(e) => updateFrontmatterField("project", e.currentTarget.value)}
            placeholder="project"
            aria-label="Draft project"
            class="h-7 w-24 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-[11px] text-ink-2 placeholder:text-muted/75"
          />
        </div>

        <div class="min-h-0 flex-1">
          <MarkdownEditor value={app.studioDraft} onchange={(next) => (app.studioDraft = next)} />
        </div>
      </Pane>

      <PaneResizer class="taku-resizer" />

      <Pane defaultSize={38} minSize={28} class="flex min-w-0 flex-col bg-sunken">
        <Tabs.Root
          value={platform}
          onValueChange={(v) => {
            platform = normalizePlatform(v);
          }}
          class="flex h-full flex-col"
        >
          <div class="flex items-center justify-between gap-2 border-b border-rule bg-canvas/80 px-4 py-2">
            <Tabs.List class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
              {#each ["linkedin", "x", "reddit", "blog"] as const as tab (tab)}
                <Tabs.Trigger
                  value={tab}
                  class="cursor-pointer rounded-[4px] px-2.5 py-1 text-xs font-medium text-muted transition-[background-color,color] duration-120 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
                >
                  {tab === "linkedin" ? "LinkedIn" : tab === "x" ? "X" : tab === "reddit" ? "Reddit" : "Blog"}
                </Tabs.Trigger>
              {/each}
            </Tabs.List>

            <span class="font-code text-xs text-muted tabular-nums">
              <NumberFlow value={liLint.chars} /> chars
            </span>
          </div>

          <div class="flex-1 overflow-y-auto p-6">
            <Tabs.Content value="linkedin" class="mx-auto max-w-[480px] space-y-3">
              <div class="space-y-4 rounded-[var(--radius-panel)] border border-rule bg-surface p-5 shadow-[var(--shadow-panel)]">
                <div class="flex items-start gap-3">
                  <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft font-editorial text-sm font-medium text-accent-ink">
                    SK
                  </div>
                  <div class="min-w-0 leading-tight">
                    <div class="text-sm font-medium text-ink">Samir K C</div>
                    <div class="mt-0.5 truncate text-xs text-muted">
                      Software and AI Systems Engineer
                    </div>
                    <div class="mt-0.5 font-code text-[10px] text-muted">Just now</div>
                  </div>
                </div>

                <div class="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                  {#if liLint.overFold && !liExpanded}
                    <span>{cleanBody.slice(0, liLint.foldIndex)}</span>
                    <button
                      type="button"
                      onclick={() => (liExpanded = true)}
                      class="ml-1 cursor-pointer font-code text-xs text-accent-ink hover:underline"
                    >
                      ...see more
                    </button>
                  {:else}
                    <span>{cleanBody}</span>
                    {#if liLint.overFold}
                      <button
                        type="button"
                        onclick={() => (liExpanded = false)}
                        class="ml-2 cursor-pointer font-code text-xs text-muted hover:text-ink"
                      >
                        show less
                      </button>
                    {/if}
                  {/if}
                </div>

                <div class="flex items-center justify-between border-t border-rule pt-3 text-xs text-muted">
                  <span>Like</span>
                  <span>Comment</span>
                  <span>Repost</span>
                  <span>Send</span>
                </div>
              </div>

              {#if liLint.warnings.length > 0}
                <ul class="space-y-1 rounded-[var(--radius-control)] bg-warn-soft px-3.5 py-2.5 font-code text-[11px] text-warn">
                  {#each liLint.warnings as w (w)}
                    <li>{w}</li>
                  {/each}
                </ul>
              {/if}
            </Tabs.Content>

            <Tabs.Content value="x" class="mx-auto max-w-[480px]">
              <div class="rounded-[var(--radius-panel)] border border-rule bg-surface p-5 shadow-[var(--shadow-panel)]">
                {#each xThread as tweet, idx (idx)}
                  <div class="flex gap-3">
                    <div class="flex flex-col items-center">
                      <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft font-editorial text-xs font-medium text-accent-ink">
                        SK
                      </div>
                      {#if idx < xThread.length - 1}
                        <div class="my-1.5 w-px flex-1 bg-rule"></div>
                      {/if}
                    </div>
                    <div class="min-w-0 flex-1 pb-4">
                      <div class="flex items-baseline gap-2 text-xs">
                        <span class="font-medium text-ink">Samir K C</span>
                        <span class="font-code text-muted">@dwskme</span>
                        <span class="ml-auto font-code text-[10px] text-muted tabular-nums">
                          {idx + 1}/{xThread.length}
                        </span>
                      </div>
                      <p class="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                        {tweet}
                      </p>
                      <div class="mt-2 font-code text-[10px] text-muted tabular-nums">
                        <NumberFlow value={tweet.length} /> / 280
                      </div>
                    </div>
                  </div>
                {/each}
              </div>
            </Tabs.Content>

            <Tabs.Content value="reddit" class="mx-auto max-w-[520px]">
              <div class="space-y-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-5 shadow-[var(--shadow-panel)]">
                <div class="flex items-center gap-3 font-code text-[11px] text-muted">
                  <span>r/SideProject</span>
                  <span>u/dwskme</span>
                </div>
                <h2 class="font-editorial text-xl font-normal text-ink">{draftTitle}</h2>
                <p class="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">
                  {cleanBody}
                </p>
                <div class="flex items-center gap-4 border-t border-rule pt-3 text-xs text-muted">
                  <span>Vote</span>
                  <span>Comments</span>
                  <span>Share</span>
                </div>
              </div>
            </Tabs.Content>

            <Tabs.Content value="blog" class="mx-auto max-w-[540px]">
              <article class="space-y-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-6 shadow-[var(--shadow-panel)]">
                <div class="font-code text-[11px] text-muted">samirkc.dev</div>
                <h2 class="font-editorial text-2xl font-normal text-ink">{draftTitle}</h2>
                <p class="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">
                  {cleanBody}
                </p>
              </article>
            </Tabs.Content>
          </div>
        </Tabs.Root>
      </Pane>
    </PaneGroup>
  </div>
</div>
