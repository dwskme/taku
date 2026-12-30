<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Tabs } from "bits-ui";
  import {
    ArrowUpRight,
    Check,
    Copy,
    Plus,
    RefreshCw,
    Save,
    Send,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import MarkdownEditor from "../components/MarkdownEditor.svelte";
  import Button from "../components/ui/Button.svelte";
  import {
    type ContentPlatform,
    type ContentRecord,
    contentRecordToMarkdown,
    fetchContent,
    formatCopyBundle,
    queuePublishSite,
    saveContent,
    slugifyTitle,
  } from "../lib/api";
  import { obsidianUrl } from "../lib/obsidian";
  import { lintLinkedIn, parseFrontmatter, splitXThread } from "../lib/preview";
  import { app } from "../lib/state.svelte";

  let platform = $state<ContentPlatform>("linkedin");
  let filter = $state<"all" | ContentPlatform>("all");
  let drafts = $state<ContentRecord[]>([]);
  let vaultNote = $state("");
  let copied = $state(false);
  let saving = $state(false);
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
</script>

<div class="space-y-6">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b hairline pb-5">
    <div class="space-y-1.5">
      <div class="text-xs text-[var(--muted)]">Content Studio</div>
      <h1 class="font-editorial text-3xl font-normal">Draft and preview.</h1>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <a
        href={obsidianUrl(activeObsidianPath)}
        class="inline-flex items-center gap-1 rounded-sm border hairline px-2.5 py-1.5 text-xs text-[var(--muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--ink)]"
      >
        <span>Edit in Obsidian</span>
        <ArrowUpRight class="h-3.5 w-3.5" />
      </a>
      <Button variant="ghost" size="sm" onclick={() => void handleReload()}>
        <RefreshCw class="h-3.5 w-3.5" />
        <span>Reload</span>
      </Button>
      <Button size="sm" disabled={saving} onclick={() => void handleSave()}>
        <Save class="h-3.5 w-3.5" />
        <span>{saving ? "Saving..." : "Save"}</span>
      </Button>
      <Button size="sm" onclick={() => void handleCopyBundle()}>
        {#if copied}
          <Check class="h-3.5 w-3.5 text-[var(--accent)]" />
          <span>Copied</span>
        {:else}
          <Copy class="h-3.5 w-3.5" />
          <span>Copy Bundle</span>
        {/if}
      </Button>
      <Button variant="accent" size="sm" disabled={queueing} onclick={() => void handleQueuePublish()}>
        <Send class="h-3.5 w-3.5" />
        <span>{queueing ? "Queueing..." : "Queue Publish"}</span>
      </Button>
    </div>
  </header>

  <div class="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)_minmax(0,1fr)]">
    <aside class="flex flex-col space-y-3 border-r hairline pr-4">
      <div class="flex items-center justify-between">
        <span class="text-xs font-medium text-[var(--muted)]">Vault drafts</span>
        <button
          type="button"
          onclick={() => {
            app.startNewDraft();
            toast.info("Started new draft");
          }}
          class="inline-flex items-center gap-1 text-xs text-[var(--accent)] cursor-pointer hover:underline"
        >
          <Plus class="h-3 w-3" />
          <span>New</span>
        </button>
      </div>

      <div class="flex flex-wrap gap-1">
        {#each ["all", "linkedin", "x", "reddit", "blog"] as const as tab (tab)}
          <button
            type="button"
            onclick={() => (filter = tab)}
            class="rounded-sm px-2 py-0.5 text-xs transition-colors cursor-pointer"
            style:background={filter === tab ? "var(--surface-raised)" : "transparent"}
            style:color={filter === tab ? "var(--ink)" : "var(--muted)"}
          >
            {tab}
          </button>
        {/each}
      </div>

      {#if drafts.length > 0}
        <ul class="divide-y hairline border-t hairline text-xs">
          {#each drafts as item (item.id)}
            <li>
              <button
                type="button"
                onclick={() => selectDraft(item)}
                class="w-full py-2.5 text-left transition-colors cursor-pointer"
                style:color={app.activeDraftId === item.id ? "var(--ink)" : "var(--muted)"}
              >
                <div class="truncate font-medium">{item.title || item.slug}</div>
                <div class="mt-0.5 flex items-center gap-2 font-code text-[10px] text-[var(--muted)]">
                  <span>{item.platform}</span>
                  <span>{item.status}</span>
                </div>
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="border-t hairline pt-3 text-xs text-[var(--muted)]">
          {vaultNote || "No drafts."}
        </p>
      {/if}
    </aside>

    <div
      class="flex flex-col overflow-hidden rounded-sm border hairline"
      style="background: var(--surface);"
    >
      <div class="flex flex-wrap items-center gap-2 border-b hairline px-3 py-2 text-xs">
        <input
          type="text"
          value={draftTitle}
          onchange={(e) => updateFrontmatterField("title", e.currentTarget.value)}
          placeholder="Title"
          aria-label="Draft title"
          class="min-w-0 flex-1 rounded-sm border hairline px-2 py-1 text-xs focus:outline-none"
          style="background: var(--bg); color: var(--ink);"
        />
        <input
          type="text"
          value={draftStatus}
          onchange={(e) => updateFrontmatterField("status", e.currentTarget.value)}
          placeholder="status"
          aria-label="Draft status"
          class="w-20 rounded-sm border hairline px-2 py-1 font-code text-[11px] focus:outline-none"
          style="background: var(--bg); color: var(--muted);"
        />
        <input
          type="text"
          value={draftProject}
          onchange={(e) => updateFrontmatterField("project", e.currentTarget.value)}
          placeholder="project"
          aria-label="Draft project"
          class="w-24 rounded-sm border hairline px-2 py-1 font-code text-[11px] focus:outline-none"
          style="background: var(--bg); color: var(--muted);"
        />
      </div>
      <div class="flex-1">
        <MarkdownEditor value={app.studioDraft} onchange={(next) => (app.studioDraft = next)} />
      </div>
    </div>

    <div class="flex flex-col gap-4">
      <Tabs.Root
        value={platform}
        onValueChange={(v) => {
          platform = normalizePlatform(v);
        }}
      >
        <div class="flex items-center justify-between gap-2">
          <Tabs.List
            class="inline-flex gap-1 rounded-sm border hairline p-0.5"
            style="background: var(--surface);"
          >
            {#each ["linkedin", "x", "reddit", "blog"] as const as tab (tab)}
              <Tabs.Trigger
                value={tab}
                class="rounded-sm px-2.5 py-1 text-xs transition-colors cursor-pointer data-[state=active]:bg-[var(--surface-raised)] data-[state=active]:text-[var(--ink)] text-[var(--muted)]"
              >
                {tab}
              </Tabs.Trigger>
            {/each}
          </Tabs.List>

          <span class="font-code text-xs text-[var(--muted)]">
            <NumberFlow value={liLint.chars} /> chars
          </span>
        </div>

        <Tabs.Content value="linkedin" class="mt-4">
          <div
            class="space-y-4 rounded-sm border hairline p-5"
            style="background: var(--surface);"
          >
            <div class="flex items-start gap-3">
              <div
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-editorial text-sm font-medium"
                style="background: var(--accent-soft); color: var(--accent);"
              >
                SK
              </div>
              <div class="min-w-0 leading-tight">
                <div class="text-sm font-semibold">Samir K C</div>
                <div class="mt-0.5 truncate text-xs text-[var(--muted)]">
                  Software and AI Systems Engineer
                </div>
                <div class="mt-0.5 font-code text-[10px] text-[var(--muted)]">Just now</div>
              </div>
            </div>

            <div class="whitespace-pre-wrap text-sm leading-relaxed">
              {#if liLint.overFold && !liExpanded}
                <span>{cleanBody.slice(0, liLint.foldIndex)}</span>
                <button
                  type="button"
                  onclick={() => (liExpanded = true)}
                  class="ml-1 font-code text-xs text-[var(--accent)] cursor-pointer"
                >
                  ...see more
                </button>
              {:else}
                <span>{cleanBody}</span>
                {#if liLint.overFold}
                  <button
                    type="button"
                    onclick={() => (liExpanded = false)}
                    class="ml-2 font-code text-xs text-[var(--muted)] cursor-pointer"
                  >
                    show less
                  </button>
                {/if}
              {/if}
            </div>

            <div class="flex items-center justify-between border-t hairline pt-3 text-xs text-[var(--muted)]">
              <span>Like</span>
              <span>Comment</span>
              <span>Repost</span>
              <span>Send</span>
            </div>

            {#if liLint.warnings.length > 0}
              <ul class="space-y-1 border-t hairline pt-2.5 font-code text-[11px] text-[var(--accent)]">
                {#each liLint.warnings as w (w)}
                  <li>{w}</li>
                {/each}
              </ul>
            {/if}
          </div>
        </Tabs.Content>

        <Tabs.Content value="x" class="mt-4">
          <div
            class="space-y-0 rounded-sm border hairline p-5"
            style="background: var(--surface);"
          >
            {#each xThread as tweet, idx (idx)}
              <div class="flex gap-3">
                <div class="flex flex-col items-center">
                  <div
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-editorial text-xs font-medium"
                    style="background: var(--accent-soft); color: var(--accent);"
                  >
                    SK
                  </div>
                  {#if idx < xThread.length - 1}
                    <div class="my-1 w-px flex-1 bg-[var(--rule)]"></div>
                  {/if}
                </div>
                <div class="min-w-0 flex-1 pb-4">
                  <div class="flex items-baseline gap-2 text-xs">
                    <span class="font-semibold">Samir K C</span>
                    <span class="font-code text-[var(--muted)]">@dwskme</span>
                    <span class="ml-auto font-code text-[10px] text-[var(--muted)]">
                      {idx + 1}/{xThread.length}
                    </span>
                  </div>
                  <p class="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{tweet}</p>
                  <div class="mt-2 font-code text-[10px] text-[var(--muted)]">
                    <NumberFlow value={tweet.length} /> / 280
                  </div>
                </div>
              </div>
            {/each}
          </div>
        </Tabs.Content>

        <Tabs.Content value="reddit" class="mt-4">
          <div
            class="space-y-3 rounded-sm border hairline p-5"
            style="background: var(--surface);"
          >
            <div class="flex items-center gap-3 font-code text-[11px] text-[var(--muted)]">
              <span>r/SideProject</span>
              <span>u/dwskme</span>
            </div>
            <h2 class="font-editorial text-xl font-normal">{draftTitle}</h2>
            <p class="whitespace-pre-wrap text-sm leading-relaxed text-[var(--muted)]">
              {cleanBody}
            </p>
            <div class="flex items-center gap-4 border-t hairline pt-3 text-xs text-[var(--muted)]">
              <span>Vote</span>
              <span>Comments</span>
              <span>Share</span>
            </div>
          </div>
        </Tabs.Content>

        <Tabs.Content value="blog" class="mt-4">
          <article
            class="space-y-3 rounded-sm border hairline p-5"
            style="background: var(--surface);"
          >
            <div class="font-code text-[11px] text-[var(--muted)]">samirkc.dev</div>
            <h2 class="font-editorial text-2xl font-normal">{draftTitle}</h2>
            <p class="whitespace-pre-wrap text-sm leading-relaxed text-[var(--muted)]">
              {cleanBody}
            </p>
          </article>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  </div>
</div>
