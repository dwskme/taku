<script lang="ts">
  import SvelteMarkdown from "@humanspeak/svelte-markdown";
  import NumberFlow from "@number-flow/svelte";
  import { Tabs } from "bits-ui";
  import { untrack } from "svelte";
  import {
    Calendar,
    Check,
    Code2,
    Copy,
    ExternalLink,
    FileCheck2,
    FileText,
    Heading1,
    Heading2,
    ListChecks,
    Loader2,
    Minus,
    Plus,
    Quote,
    RefreshCw,
    Save,
    Send,
    Slash,
    Sparkles,
    Trash2,
  } from "lucide-svelte";
  import { Pane, PaneGroup, PaneResizer } from "paneforge";
  import { toast } from "svelte-sonner";
  import MarkdownEditor from "../components/MarkdownEditor.svelte";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import ProjectPill from "../components/ui/ProjectPill.svelte";
  import SelectMenu from "../components/ui/SelectMenu.svelte";
  import {
    type ContentLintResult,
    type ContentPlatform,
    type ContentRecord,
    type DecisionRecord,
    type GenerateKitMood,
    type SnippetRecord,
    type TaskRecord,
    type TemplateRecord,
    type TonePreset,
    checkObsidianConflict,
    contentRecordToMarkdown,
    deleteContent,
    deleteTemplate,
    fetchContent,
    fetchDecisions,
    fetchSnippets,
    fetchTasks,
    fetchTemplates,
    fetchTones,
    formatCopyBundle,
    generateKit,
    lintContent,
    queuePublishSite,
    saveContent,
    saveTemplate,
    slugifyTitle,
  } from "../lib/api";
  import { cn } from "../lib/cn";
  import { generateHookVariations, scoreDraft } from "../lib/critic";
  import { obsidianUrl } from "../lib/obsidian";
  import { lintLinkedIn, parseFrontmatter, splitXThread } from "../lib/preview";
  import { NEW_DRAFT_TEMPLATE, app } from "../lib/state.svelte";

  const SLASH_BLOCKS = [
    { label: "Heading 1", insert: "\n# Heading\n" },
    { label: "Heading 2", insert: "\n## Section\n" },
    { label: "Callout", insert: "\n> **Note:** Key insight here.\n" },
    { label: "Code block", insert: "\n```ts\n// code\n```\n" },
    { label: "Checklist", insert: "\n- [ ] First step\n- [ ] Second step\n" },
    { label: "Divider", insert: "\n---\n" },
  ] as const;

  const MOOD_PRESETS: ReadonlyArray<{ id: GenerateKitMood; label: string; when: string }> = [
    { id: "ship-log", label: "Ship Log", when: "Factual changelog of what shipped + honest limit" },
    { id: "story", label: "Story", when: "Start from a tiny friction point → pivot → lesson" },
    { id: "contrarian", label: "Sharp Contrarian", when: "Challenge a default habit + where your take breaks" },
    { id: "technical", label: "Deep Tech", when: "Architecture, numbers, trade-offs for engineers" },
    { id: "calm", label: "Calm Minimal", when: "Quiet editorial tone, zero hype or exclamation marks" },
    { id: "show-hn", label: "Show HN", when: "Dry builder-to-builder pitch with clear limits" },
  ];

  let showAssistant = $state(false);

  let studioView = $state<"editor" | "calendar">("editor");
  let mobilePane = $state<"drafts" | "write" | "preview">("write");
  let sidebarTab = $state<"drafts" | "templates">("drafts");
  let editorMode = $state<"raw" | "rich">("raw");
  let slashOpen = $state(false);

  let moodThought = $state("");
  let moodCreateTasks = $state(false);
  let pendingHumanizerDraft = $state<{
    title: string;
    platform: string;
    markdown: string;
    body: string;
    mood: string;
    taskCount: number;
    used_ai: boolean;
  } | null>(null);
  let generatingMood = $state<GenerateKitMood | null>(null);

  let platform = $state<string>("linkedin");
  let filter = $state<string>("all");
  let drafts = $state<ContentRecord[]>([]);
  let draftsLoaded = $state(false);
  let lastScopedProject = $state("");
  let linkedTasks = $state<TaskRecord[]>([]);
  let linkedDecisions = $state<DecisionRecord[]>([]);

  $effect(() => {
    const proj = draftProject.trim();
    if (!proj) {
      linkedTasks = [];
      linkedDecisions = [];
      return;
    }
    let active = true;
    void Promise.all([fetchTasks(), fetchDecisions()]).then(([tRes, dRes]) => {
      if (!active) return;
      linkedTasks = tRes.ok ? tRes.data.filter((t) => t.project === proj).slice(0, 4) : [];
      linkedDecisions = dRes.ok ? dRes.data.filter((d) => d.project === proj).slice(0, 4) : [];
    });
    return () => {
      active = false;
    };
  });
  let templates = $state<TemplateRecord[]>([]);
  let snippets = $state<SnippetRecord[]>([]);
  let tones = $state<TonePreset[]>([]);
  let activeToneSlug = $state<string>("direct-devlog");
  let showPrePrompt = $state(false);
  let vaultNote = $state("");

  let copied = $state(false);
  let saving = $state(false);
  let savedSnapshot = $state(app.studioDraft);
  let loadedAtMs = $state(Date.now());
  let externalConflict = $state(false);
  const isDirty = $derived(app.studioDraft !== savedSnapshot);

  $effect(() => {
    if (typeof window === "undefined") return;
    const onFocus = () => {
      if (!app.activeDraftId || !activeObsidianPath) return;
      void checkObsidianConflict(activeObsidianPath, loadedAtMs).then((res) => {
        if (res.ok && res.data.conflict) externalConflict = true;
      });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  });

  $effect(() => {
    if (typeof window === "undefined") return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  });
  let deleting = $state(false);
  let queueing = $state(false);
  let liExpanded = $state(false);

  let linting = $state(false);
  let lintResult = $state<ContentLintResult | null>(null);
  let showCritique = $state(false);

  let newTplName = $state("");
  let newTplPlatform = $state("newsletter");
  let savingTpl = $state(false);

  const parsed = $derived(parseFrontmatter(app.studioDraft));
  const cleanBody = $derived(parsed.body.trim());
  const liLint = $derived(lintLinkedIn(parsed.body));
  const xThread = $derived(splitXThread(parsed.body));
  const draftTitle = $derived(String(parsed.frontmatter.title ?? "Untitled"));
  const draftStatus = $derived(String(parsed.frontmatter.status ?? "draft"));
  const draftProject = $derived(String(parsed.frontmatter.project ?? ""));
  const visibleDrafts = $derived.by(() => {
    const proj = app.activeProject.trim().toLowerCase();
    if (!proj) return drafts;
    return drafts.filter((item) => (item.project ?? "").trim().toLowerCase() === proj);
  });
  const scorecard = $derived(scoreDraft(parsed.body, platform));
  const hookVariations = $derived(generateHookVariations(draftTitle, parsed.body));

  function applyHook(hook: string) {
    const raw = app.studioDraft;
    const fmMatch = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/);
    const fm = fmMatch ? fmMatch[0] : "";
    const rest = fmMatch ? raw.slice(fm.length) : raw;
    const trimmed = rest.trimStart();
    const lines = trimmed.split(/\r?\n/);
    if (lines.length === 0 || (lines.length === 1 && !lines[0].trim())) {
      app.studioDraft = `${fm}${hook}\n`;
    } else {
      lines[0] = hook;
      app.studioDraft = `${fm}${lines.join("\n")}`;
    }
    toast.success("Hook applied to draft");
  }

  const localWordCount = $derived(
    cleanBody ? cleanBody.split(/\s+/).filter(Boolean).length : 0,
  );
  const localReadMins = $derived(Math.max(1, Math.ceil(localWordCount / 220)));

  function normalizePlatform(value: unknown): ContentPlatform {
    if (value === "x" || value === "reddit" || value === "blog") return value;
    return "linkedin";
  }

  async function loadDrafts(nextFilter: string) {
    const res = await fetchContent(nextFilter === "all" ? undefined : nextFilter);
    if (res.ok) {
      drafts = res.data;
      vaultNote = res.data.length === 0 ? "No saved drafts yet." : "";
      draftsLoaded = true;
      return;
    }
    if (res.offline) {
      drafts = [];
      vaultNote = "Backend offline. Local editor active.";
      draftsLoaded = true;
      return;
    }
    vaultNote = `Error (${res.status})`;
    draftsLoaded = true;
  }

  async function loadAux() {
    const [tplRes, snipRes, toneRes] = await Promise.all([
      fetchTemplates(),
      fetchSnippets(),
      fetchTones(),
    ]);
    if (tplRes.ok) templates = tplRes.data;
    if (snipRes.ok) snippets = snipRes.data;
    if (toneRes.ok) {
      tones = toneRes.data;
      if (tones.length > 0 && !tones.some((t) => t.slug === activeToneSlug)) {
        activeToneSlug = tones[0].slug;
      }
    }
  }

  const activeTone = $derived(tones.find((t) => t.slug === activeToneSlug) ?? tones[0] ?? null);
  const composedPrePrompt = $derived.by(() => {
    if (!activeTone) return "";
    const proj = draftProject.trim() || app.activeProject || "";
    const header = `[Tone: ${activeTone.name} | Visual theme: ${activeTone.visual_theme} | Platform: ${platform || "linkedin"}]`;
    return [header, proj ? `[Project: ${proj}]` : "", activeTone.prompt].filter(Boolean).join("\n");
  });
  const toneOptions = $derived(
    tones.map((t) => ({ value: t.slug, label: `${t.name} (${t.visual_theme})` })),
  );

  $effect(() => {
    void loadDrafts(filter);
  });

  $effect(() => {
    const proj = app.activeProject.trim();
    if (!proj) {
      lastScopedProject = "";
      return;
    }
    if (!draftsLoaded || proj === lastScopedProject) return;
    lastScopedProject = proj;

    const currentProject = untrack(() => draftProject.trim());
    if (currentProject.toLowerCase() === proj.toLowerCase()) {
      return;
    }

    const dirty = untrack(() => isDirty);
    if (
      dirty &&
      typeof window !== "undefined" &&
      !window.confirm(`Switch Studio draft to project "${proj}"? Unsaved edits will be discarded.`)
    ) {
      return;
    }

    const match = untrack(() =>
      drafts.find((item) => (item.project ?? "").trim().toLowerCase() === proj.toLowerCase()),
    );
    if (match) {
      selectDraft(match);
      return;
    }

    const escaped = proj.replace(/"/g, '\\"');
    app.activeDraftId = undefined;
    app.studioDraft = NEW_DRAFT_TEMPLATE.replace('project: ""', `project: "${escaped}"`);
    savedSnapshot = app.studioDraft;
    loadedAtMs = Date.now();
    externalConflict = false;
    platform = "linkedin";
    liExpanded = false;
  });

  $effect(() => {
    const fmPlatform = parsed.frontmatter.platform;
    if (typeof fmPlatform === "string" && fmPlatform.trim()) {
      platform = fmPlatform.trim();
    }
  });

  $effect(() => {
    if (!slashOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") slashOpen = false;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function handleGenerateMood(mood: GenerateKitMood) {
    const thought = moodThought.trim() || draftTitle || "Share a concrete engineering update";
    generatingMood = mood;
    const res = await generateKit({
      thought,
      project: draftProject || app.activeProject || undefined,
      mood,
      platform: platform || "linkedin",
      create_tasks: moodCreateTasks,
      use_ai: true,
    });
    generatingMood = null;
    if (res.ok) {
      const safeTitle = (res.data.title || "Untitled draft").replace(/"/g, '\\"');
      const nextMarkdown =
        res.data.markdown ||
        `---\ntitle: "${safeTitle}"\nplatform: "${res.data.platform || platform || "linkedin"}"\nstatus: "draft"\nproject: "${res.data.project || draftProject || app.activeProject || ""}"\n---\n\n${res.data.body}`;
      pendingHumanizerDraft = {
        title: res.data.title || "Untitled draft",
        platform: res.data.platform || platform,
        markdown: nextMarkdown,
        body: res.data.body,
        mood,
        taskCount: res.data.created_tasks?.length ?? 0,
        used_ai: Boolean((res.data as { used_ai?: boolean }).used_ai),
      };
      moodThought = "";
      toast.success("Humanizer preview ready — apply or discard");
      return;
    }
    if (res.offline) toast.info("Backend offline");
    else toast.error(`Generate failed (${res.status})`);
  }

  $effect(() => {
    void loadAux();
  });

  const activeObsidianPath = $derived.by(() => {
    const match = drafts.find((d) => d.id === app.activeDraftId);
    if (match?.path) return match.path;
    const slug = slugifyTitle(String(parsed.frontmatter.slug ?? draftTitle));
    return `content/${String(parsed.frontmatter.platform ?? platform)}/${slug}.md`;
  });

  const calendarDays = $derived.by(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthLabel = now.toLocaleString("en-US", { month: "long", year: "numeric" });
    const cells: Array<{ day: number | null; iso: string; items: ContentRecord[] }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, iso: "", items: [] });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const items = visibleDrafts.filter((item) => (item.updated ?? "").startsWith(iso));
      cells.push({ day: d, iso, items });
    }
    return { monthLabel, cells };
  });

  function selectDraft(item: ContentRecord) {
    app.activeDraftId = item.id;
    app.studioDraft = contentRecordToMarkdown(item);
    savedSnapshot = app.studioDraft;
    loadedAtMs = Date.now();
    externalConflict = false;
    platform = item.platform || "linkedin";
    liExpanded = false;
    studioView = "editor";
  }

  function applyTemplate(tpl: TemplateRecord) {
    const proj = (app.activeProject || "").trim().replace(/"/g, '\\"');
    app.activeDraftId = undefined;
    app.studioDraft = `---\ntitle: "${tpl.name}"\nplatform: "${tpl.platform}"\nstatus: "draft"\nproject: "${proj}"\n---\n\n${tpl.body.trim()}\n`;
    platform = tpl.platform || "linkedin";
    toast.success(`Loaded ${tpl.name} template`);
  }

  function insertIntoDraft(snippet: string) {
    app.studioDraft = `${app.studioDraft.trimEnd()}\n${snippet}`;
    slashOpen = false;
  }

  function updateFrontmatterField(key: "title" | "status" | "project", value: string) {
    const escaped = value.replace(/"/g, '\\"');
    const regex = new RegExp(`^(${key}:\\s*).*$`, "m");
    if (regex.test(app.studioDraft)) {
      app.studioDraft = app.studioDraft.replace(regex, `$1"${escaped}"`);
    }
  }

  async function handleSave(): Promise<ContentRecord | null> {
    if (!draftTitle.trim()) {
      toast.error("Draft title is required");
      return null;
    }
    saving = true;
    const title = draftTitle.trim();
    const fmPlatform = String(parsed.frontmatter.platform ?? platform).trim() || "linkedin";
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
      savedSnapshot = app.studioDraft;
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

  async function handleLint() {
    if (linting) return;
    linting = true;
    const res = await lintContent(cleanBody, draftTitle, platform);
    linting = false;
    if (res.ok) {
      lintResult = res.data;
      if (res.data.warnings.length === 0 && res.data.ai_cliches.length === 0) {
        toast.success("Prose lint clean");
      } else {
        toast.info(`Found ${res.data.warnings.length + res.data.ai_cliches.length} lint notes`);
      }
      return;
    }
    if (res.offline) toast.info("Backend offline");
    else toast.error(`Lint failed (${res.status})`);
  }

  async function handleSaveTemplate(e: SubmitEvent) {
    e.preventDefault();
    if (!newTplName.trim() || savingTpl) return;
    savingTpl = true;
    const res = await saveTemplate({
      name: newTplName.trim(),
      platform: newTplPlatform.trim() || "blog",
      body: cleanBody || "# Section\n\nWrite here...",
    });
    savingTpl = false;
    if (res.ok) {
      newTplName = "";
      toast.success(`Saved template ${res.data.name}`);
      await loadAux();
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  async function handleDeleteTemplate(slug: string) {
    const res = await deleteTemplate(slug);
    if (res.ok) {
      templates = templates.filter((t) => t.slug !== slug);
      toast.success("Deleted template");
    }
  }

  async function handleCopyBundle() {
    const text = formatCopyBundle(normalizePlatform(platform), draftTitle, parsed.body, xThread);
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
      savedSnapshot = app.studioDraft;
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
    <div class="flex min-w-0 flex-wrap items-center gap-3">
      <h1 class="font-editorial text-[24px] font-medium leading-tight tracking-[-0.02em] text-ink">
        Content Studio
      </h1>
      <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
        <button
          type="button"
          onclick={() => (studioView = "editor")}
          class={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors duration-110",
            studioView === "editor"
              ? "bg-surface text-ink shadow-[var(--shadow-control)]"
              : "text-muted hover:text-ink",
          )}
        >
          <FileText class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Editor</span>
        </button>
        <button
          type="button"
          onclick={() => (studioView = "calendar")}
          class={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors duration-110",
            studioView === "calendar"
              ? "bg-surface text-ink shadow-[var(--shadow-control)]"
              : "text-muted hover:text-ink",
          )}
        >
          <Calendar class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Calendar</span>
        </button>
      </div>
      <span class="hidden truncate font-code text-xs text-muted xl:inline">{activeObsidianPath}</span>
      {#if isDirty}
        <Badge variant="warn">Unsaved</Badge>
      {/if}
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <a
        href={obsidianUrl(activeObsidianPath)}
        class="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:bg-raised hover:text-ink"
      >
        <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
        <span>Obsidian</span>
      </a>
      <Button variant="ghost" size="sm" onclick={() => app.openAsk(app.studioDraft)}>
        <Sparkles class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
        <span>Ask about draft</span>
      </Button>
      <Button variant="ghost" size="sm" loading={linting} onclick={() => void handleLint()}>
        <FileCheck2 class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>Lint</span>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label="Reload draft"
        title="Reload draft"
        onclick={() => void handleReload()}
      >
        <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.85} />
      </Button>
      {#if app.activeDraftId}
        <Button
          variant="danger"
          size="sm"
          aria-label="Delete draft"
          title="Delete draft"
          loading={deleting}
          onclick={() => void handleDeleteDraft()}
        >
          <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
        </Button>
      {/if}
      <Button variant="default" size="sm" loading={saving} onclick={() => void handleSave()}>
        {#if saving}
          <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {:else}
          <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
        {/if}
        <span>{saving ? "Saving..." : "Save"}</span>
      </Button>
      <Button variant="default" size="sm" onclick={() => void handleCopyBundle()}>
        {#if copied}
          <Check class="h-3.5 w-3.5 text-ok" strokeWidth={2} />
          <span>Copied</span>
        {:else}
          <Copy class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Copy</span>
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
          <Send class="h-3.5 w-3.5" strokeWidth={1.85} />
        {/if}
        <span>{queueing ? "Queueing..." : "Queue Publish"}</span>
      </Button>
    </div>
  </header>

  {#if studioView === "calendar"}
    <div class="flex-1 overflow-y-auto pt-5">
      <div class="mb-4 flex items-baseline justify-between">
        <h2 class="font-editorial text-xl font-medium text-ink">{calendarDays.monthLabel}</h2>
        <span class="font-code text-xs text-muted tabular-nums">{visibleDrafts.length} drafts indexed</span>
      </div>
      <div class="grid grid-cols-7 gap-2">
        {#each ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as dow (dow)}
          <div class="px-2 py-1 font-code text-[11px] text-muted">{dow}</div>
        {/each}
        {#each calendarDays.cells as cell, idx (idx)}
          <div class="min-h-[96px] rounded-[var(--radius-panel)] border border-rule bg-surface p-2">
            {#if cell.day !== null}
              <div class="mb-1.5 font-code text-[11px] text-muted tabular-nums">{cell.day}</div>
              <div class="flex flex-col gap-1">
                {#each cell.items as item (item.id)}
                  <button
                    type="button"
                    onclick={() => selectDraft(item)}
                    class="w-full cursor-pointer truncate rounded-[4px] bg-accent-soft px-1.5 py-0.5 text-left text-[11px] font-medium text-accent-ink hover:opacity-90"
                  >
                    {item.title || item.slug}
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {:else}
    <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <ProjectPill />
        <Button
          variant={showAssistant ? "accent" : "default"}
          size="sm"
          onclick={() => {
            showAssistant = !showAssistant;
          }}
        >
          <Sparkles class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>{showAssistant ? "Hide Draft Assistant" : "Draft Assistant"}</span>
        </Button>
        {#if activeTone}
          <Badge variant="muted">{activeTone.name}</Badge>
        {/if}
      </div>
      {#if !showAssistant && activeTone}
        <button
          type="button"
          onclick={() => app.openAsk(`${composedPrePrompt}\n\n---\n\n${app.studioDraft}`)}
          class="cursor-pointer font-code text-[11px] text-accent-ink hover:underline"
        >
          Ask AI with {activeTone.name}
        </button>
      {/if}
    </div>

    {#if showAssistant}
      <div class="mt-2.5 space-y-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-4 text-xs shadow-[var(--shadow-panel)]">
        <div class="flex flex-wrap items-center gap-2">
          <Input
            surface="sunken"
            bind:value={moodThought}
            placeholder="Drop a raw thought, then pick a style below..."
            aria-label="Thought for mood generator"
            class="h-8.5 min-w-[220px] flex-1 text-xs"
          />
          <label class="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted">
            <input type="checkbox" bind:checked={moodCreateTasks} class="h-3.5 w-3.5 accent-accent" />
            <span>+ tasks</span>
          </label>
        </div>

        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {#each MOOD_PRESETS as m (m.id)}
            <button
              type="button"
              disabled={generatingMood !== null}
              onclick={() => void handleGenerateMood(m.id)}
              class="flex cursor-pointer flex-col items-start gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken/70 px-3 py-2 text-left transition-colors hover:border-accent hover:bg-raised disabled:opacity-50"
            >
              <span class="font-medium text-ink">
                {generatingMood === m.id ? "Drafting..." : m.label}
              </span>
              <span class="text-[11px] leading-snug text-muted">{m.when}</span>
            </button>
          {/each}
        </div>

        {#if tones.length > 0}
          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-code text-[10px] text-muted">Voice Preset</span>
              <div class="w-48">
                <SelectMenu
                  value={activeToneSlug}
                  options={toneOptions}
                  ariaLabel="Tone preset"
                  onchange={(v) => {
                    activeToneSlug = v;
                  }}
                />
              </div>
              {#if activeTone}
                <Badge variant={activeTone.visual_theme === "paper" ? "muted" : "accent"}>
                  {activeTone.visual_theme === "paper" ? "Paper visual" : "Ink visual"}
                </Badge>
              {/if}
            </div>
            {#if activeTone}
              <div class="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => {
                    showPrePrompt = !showPrePrompt;
                  }}
                >
                  {showPrePrompt ? "Hide prompt" : "Inspect prompt"}
                </Button>
                <Button
                  variant="accent"
                  size="sm"
                  onclick={() => app.openAsk(`${composedPrePrompt}\n\n---\n\n${app.studioDraft}`)}
                >
                  Ask w/ tone
                </Button>
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    {#if showPrePrompt && activeTone}
      <div class="mt-2 rounded-[var(--radius-panel)] border border-rule bg-sunken px-3.5 py-2.5 text-xs">
        <div class="mb-1 flex items-center justify-between gap-2">
          <span class="font-medium text-ink">{activeTone.name}</span>
          <span class="font-code text-[11px] text-muted">
            prompts/tones/{activeTone.slug}.md — paired theme: {activeTone.visual_theme}
          </span>
        </div>
        <pre class="whitespace-pre-wrap font-code text-[11px] leading-relaxed text-ink-2">{composedPrePrompt}</pre>
      </div>
    {/if}

    {#if externalConflict}
      <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-warn/50 bg-warn-soft px-3.5 py-2 text-xs text-warn">
        <span>Modified externally in Obsidian — reload disk version or keep your local edits.</span>
        <div class="flex items-center gap-1.5">
          <Button
            variant="default"
            size="sm"
            onclick={() => {
              externalConflict = false;
              loadedAtMs = Date.now();
              void handleReload();
            }}
          >
            Reload from disk
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onclick={() => {
              externalConflict = false;
              loadedAtMs = Date.now();
            }}
          >
            Keep mine
          </Button>
        </div>
      </div>
    {/if}

    {#if pendingHumanizerDraft}
      <div class="mt-2.5 space-y-2 rounded-[var(--radius-panel)] border border-accent/40 bg-surface p-3.5 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Badge variant="accent">Humanizer preview ({pendingHumanizerDraft.mood})</Badge>
            <Badge variant={pendingHumanizerDraft.used_ai ? "ok" : "muted"}>
              {pendingHumanizerDraft.used_ai ? "AI" : "Template (no AI)"}
            </Badge>
            <span class="font-medium text-ink">{pendingHumanizerDraft.title}</span>
            {#if pendingHumanizerDraft.taskCount > 0}
              <Badge variant="muted">+{pendingHumanizerDraft.taskCount} tasks</Badge>
            {/if}
          </div>
          <div class="flex items-center gap-1.5">
            <Button
              variant="accent"
              size="sm"
              onclick={() => {
                if (!pendingHumanizerDraft) return;
                app.activeDraftId = undefined;
                app.studioDraft = pendingHumanizerDraft.markdown;
                platform = pendingHumanizerDraft.platform;
                pendingHumanizerDraft = null;
                toast.success("Applied Humanizer draft");
              }}
            >
              Apply to editor
            </Button>
            <Button variant="ghost" size="sm" onclick={() => (pendingHumanizerDraft = null)}>
              Discard
            </Button>
          </div>
        </div>
        <pre class="max-h-40 overflow-auto whitespace-pre-wrap rounded-[var(--radius-control)] bg-sunken p-2.5 font-code text-[11px] text-ink-2">{pendingHumanizerDraft.body}</pre>
      </div>
    {/if}

    <div class="mt-3 flex items-center gap-1 lg:hidden">
      {#each [
        { id: "drafts", label: "Drafts" },
        { id: "write", label: "Write" },
        { id: "preview", label: "Preview" },
      ] as const as mp (mp.id)}
        <button
          type="button"
          onclick={() => (mobilePane = mp.id)}
          class={cn(
            "flex-1 cursor-pointer rounded-[var(--radius-control)] border py-1.5 text-xs font-medium",
            mobilePane === mp.id
              ? "border-accent bg-accent-soft text-accent-ink"
              : "border-rule bg-surface text-muted",
          )}
        >
          {mp.label}
        </button>
      {/each}
    </div>

    <div class="min-h-0 flex-1 pt-3 lg:hidden">
      {#if mobilePane === "drafts"}
        <div class="h-full overflow-y-auto rounded-[var(--radius-panel)] border border-rule bg-surface p-3">
          <div class="mb-2 flex items-center justify-between">
            <span class="text-xs font-medium text-ink">Vault drafts</span>
            <Button variant="ghost" size="sm" onclick={() => app.startNewDraft()}>
              <Plus class="h-3 w-3" />
              <span>New</span>
            </Button>
          </div>
          <ul class="divide-y divide-rule">
            {#each visibleDrafts as item (item.id)}
              <li>
                <button
                  type="button"
                  onclick={() => {
                    selectDraft(item);
                    mobilePane = "write";
                  }}
                  class="w-full cursor-pointer py-2.5 text-left text-xs text-ink"
                >
                  <div class="truncate font-medium">{item.title || item.slug}</div>
                  <div class="font-code text-[10px] text-muted">{item.platform} {item.status}</div>
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {:else if mobilePane === "write"}
        <div class="flex h-full flex-col rounded-[var(--radius-panel)] border border-rule bg-surface">
          <div class="border-b border-rule px-3 py-2">
            <input
              type="text"
              value={draftTitle}
              onchange={(e) => updateFrontmatterField("title", e.currentTarget.value)}
              placeholder="Draft title"
              aria-label="Draft title"
              class="h-8 w-full rounded-[var(--radius-control)] bg-sunken px-2.5 text-sm font-medium text-ink"
            />
          </div>
          <div class="min-h-0 flex-1">
            {#if linkedTasks.length > 0 || linkedDecisions.length > 0}
              <div class="flex flex-wrap items-center gap-1.5 border-b border-rule bg-sunken/70 px-3 py-1.5 text-[11px]">
                <span class="font-code text-muted">Linked ({draftProject}):</span>
                {#each linkedTasks as t (t.id)}
                  <button
                    type="button"
                    onclick={() => app.navigate("/board")}
                    class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-ink-2 hover:border-accent hover:text-accent-ink"
                  >
                    Task: {t.title.slice(0, 28)}
                  </button>
                {/each}
                {#each linkedDecisions as d (d.slug)}
                  <button
                    type="button"
                    onclick={() => app.navigate("/visual")}
                    class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-ink-2 hover:border-accent hover:text-accent-ink"
                  >
                    ADR: {(d.title || d.slug).slice(0, 28)}
                  </button>
                {/each}
              </div>
            {/if}
            <MarkdownEditor
              value={app.studioDraft}
              ariaLabel="Markdown draft editor"
              onchange={(next) => (app.studioDraft = next)}
            />
          </div>
        </div>
      {:else}
        <div class="h-full overflow-y-auto rounded-[var(--radius-panel)] border border-rule bg-surface p-5">
          <div class="mb-2 font-code text-[11px] text-muted">{platform} preview ({localWordCount}w)</div>
          <h2 class="mb-2 font-editorial text-xl font-medium text-ink">{draftTitle}</h2>
          <p class="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{cleanBody}</p>
        </div>
      {/if}
    </div>

    <div class="hidden min-h-0 flex-1 pt-3 lg:block">
      <PaneGroup
        direction="horizontal"
        autoSaveId="taku-studio-panes"
        class="h-full border-t border-b border-rule"
      >
        <Pane defaultSize={20} minSize={16} maxSize={28} class="flex min-w-0 flex-col bg-surface">
          <div class="flex flex-wrap items-center justify-between gap-1 border-b border-rule px-3 py-2">
            <div class="inline-flex gap-1">
              <button
                type="button"
                onclick={() => (sidebarTab = "drafts")}
                class={cn(
                  "cursor-pointer rounded-[4px] px-2 py-0.5 text-xs font-medium",
                  sidebarTab === "drafts" ? "bg-raised text-ink" : "text-muted hover:text-ink",
                )}
              >
                Drafts
              </button>
              <button
                type="button"
                onclick={() => (sidebarTab = "templates")}
                class={cn(
                  "cursor-pointer rounded-[4px] px-2 py-0.5 text-xs font-medium",
                  sidebarTab === "templates" ? "bg-raised text-ink" : "text-muted hover:text-ink",
                )}
              >
                Templates
              </button>
            </div>
            <button
              type="button"
              onclick={() => {
                app.startNewDraft();
                toast.info("Started new draft");
              }}
              class="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-control)] px-1.5 py-0.5 text-xs font-medium text-accent-ink hover:bg-accent-soft"
            >
              <Plus class="h-3 w-3" strokeWidth={2} />
              <span>New</span>
            </button>
          </div>

          {#if sidebarTab === "drafts"}
            <div class="flex flex-wrap gap-1 border-b border-rule px-3 py-2">
              {#each ["all", "linkedin", "x", "reddit", "blog"] as const as tab (tab)}
                <button
                  type="button"
                  onclick={() => (filter = tab)}
                  class={cn(
                    "cursor-pointer rounded-[4px] px-2 py-0.5 text-xs transition-[background-color,color] duration-110",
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
              {#if visibleDrafts.length > 0}
                <ul class="divide-y divide-rule">
                  {#each visibleDrafts as item (item.id)}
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
                  {vaultNote || (app.activeProject ? `No drafts for ${app.activeProject}.` : "No drafts.")}
                </p>
              {/if}
            </div>
          {:else}
            <div class="flex-1 space-y-3 overflow-y-auto p-3">
              <form onsubmit={(e) => void handleSaveTemplate(e)} class="space-y-2 border-b border-rule pb-3">
                <Input
                  surface="sunken"
                  bind:value={newTplName}
                  placeholder="Save current as template..."
                  class="h-7.5 text-xs"
                />
                <div class="flex items-center gap-1.5">
                  <Input
                    surface="sunken"
                    bind:value={newTplPlatform}
                    placeholder="channel (youtube, changelog...)"
                    class="h-7.5 flex-1 font-code text-[11px]"
                  />
                  <Button type="submit" variant="default" size="sm" loading={savingTpl}>
                    <Plus class="h-3 w-3" />
                  </Button>
                </div>
              </form>

              <ul class="divide-y divide-rule">
                {#each templates as tpl (tpl.slug)}
                  <li class="flex items-center justify-between gap-2 py-2">
                    <button
                      type="button"
                      onclick={() => applyTemplate(tpl)}
                      class="min-w-0 flex-1 cursor-pointer text-left hover:text-accent-ink"
                    >
                      <div class="truncate text-xs font-medium text-ink">{tpl.name}</div>
                      <div class="font-code text-[10px] text-muted">{tpl.platform}</div>
                    </button>
                    {#if !tpl.builtin}
                      <button
                        type="button"
                        onclick={() => void handleDeleteTemplate(tpl.slug)}
                        aria-label="Delete template"
                        class="cursor-pointer text-muted hover:text-danger"
                      >
                        <Trash2 class="h-3 w-3" />
                      </button>
                    {/if}
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
        </Pane>

        <PaneResizer class="taku-resizer" />

        <Pane defaultSize={42} minSize={30} class="flex min-w-0 flex-col bg-surface">
          <div class="space-y-2 border-b border-rule px-4 py-2.5">
            <input
              type="text"
              value={draftTitle}
              onchange={(e) => updateFrontmatterField("title", e.currentTarget.value)}
              placeholder="Draft title"
              aria-label="Draft title"
              class="h-8 w-full rounded-[var(--radius-control)] border border-transparent bg-transparent px-2 text-base font-medium text-ink placeholder:text-muted hover:bg-sunken/70 focus-visible:bg-canvas"
            />
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <input
                  type="text"
                  value={draftStatus}
                  onchange={(e) => updateFrontmatterField("status", e.currentTarget.value)}
                  placeholder="status"
                  aria-label="Draft status"
                  class="h-7 w-20 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-[11px] text-ink-2"
                />
                <input
                  type="text"
                  value={draftProject}
                  onchange={(e) => updateFrontmatterField("project", e.currentTarget.value)}
                  placeholder="project"
                  aria-label="Draft project"
                  class="h-7 w-28 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-[11px] text-ink-2"
                />
              </div>
              <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5 text-[11px]">
                <button
                  type="button"
                  onclick={() => (editorMode = "raw")}
                  class={editorMode === "raw"
                    ? "cursor-pointer rounded-[4px] bg-surface px-2 py-0.5 font-medium text-ink shadow-[var(--shadow-control)]"
                    : "cursor-pointer rounded-[4px] px-2 py-0.5 text-muted hover:text-ink"}
                >
                  Raw
                </button>
                <button
                  type="button"
                  onclick={() => (editorMode = "rich")}
                  class={editorMode === "rich"
                    ? "cursor-pointer rounded-[4px] bg-surface px-2 py-0.5 font-medium text-ink shadow-[var(--shadow-control)]"
                    : "cursor-pointer rounded-[4px] px-2 py-0.5 text-muted hover:text-ink"}
                >
                  Block
                </button>
              </div>
            </div>
          </div>

          {#if editorMode === "rich"}
            <div class="relative flex flex-wrap items-center gap-1 border-b border-rule bg-sunken/60 px-3 py-1.5">
              <button
                type="button"
                onclick={() => insertIntoDraft("\n# Heading\n")}
                title="Insert H1"
                class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink"
              >
                <Heading1 class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onclick={() => insertIntoDraft("\n## Section\n")}
                title="Insert H2"
                class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink"
              >
                <Heading2 class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onclick={() => insertIntoDraft("\n> Callout quote\n")}
                title="Insert quote"
                class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink"
              >
                <Quote class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onclick={() => insertIntoDraft("\n```ts\n// code\n```\n")}
                title="Insert code block"
                class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink"
              >
                <Code2 class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onclick={() => insertIntoDraft("\n- [ ] Task item\n")}
                title="Insert checklist"
                class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink"
              >
                <ListChecks class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onclick={() => insertIntoDraft("\n---\n")}
                title="Insert divider"
                class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink"
              >
                <Minus class="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onclick={() => (slashOpen = !slashOpen)}
                class="ml-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-[4px] border border-rule bg-surface px-2 text-xs text-ink hover:border-rule-strong"
              >
                <Slash class="h-3 w-3 text-accent" />
                <span>Insert block / snippet</span>
              </button>

              {#if slashOpen}
                <div class="absolute right-3 top-10 z-30 w-64 rounded-[var(--radius-panel)] border border-rule-strong bg-overlay p-1.5 shadow-[var(--shadow-overlay)]">
                  {#each SLASH_BLOCKS as blk (blk.label)}
                    <button
                      type="button"
                      onclick={() => insertIntoDraft(blk.insert)}
                      class="flex w-full cursor-pointer items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-xs text-ink hover:bg-raised"
                    >
                      <span>{blk.label}</span>
                    </button>
                  {/each}
                  {#if snippets.length > 0}
                    <div class="my-1 h-px bg-rule"></div>
                    <div class="px-2.5 py-1 text-[11px] font-medium text-muted">Vault snippets</div>
                    {#each snippets.slice(0, 5) as sn (sn.slug)}
                      <button
                        type="button"
                        onclick={() => insertIntoDraft(sn.body)}
                        class="flex w-full cursor-pointer items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-xs text-ink hover:bg-raised"
                      >
                        <span class="truncate">{sn.title}</span>
                      </button>
                    {/each}
                  {/if}
                </div>
              {/if}
            </div>
          {/if}

          <div class="min-h-0 flex-1">
            {#if linkedTasks.length > 0 || linkedDecisions.length > 0}
              <div class="flex flex-wrap items-center gap-1.5 border-b border-rule bg-sunken/70 px-3 py-1.5 text-[11px]">
                <span class="font-code text-muted">Linked ({draftProject}):</span>
                {#each linkedTasks as t (t.id)}
                  <button
                    type="button"
                    onclick={() => app.navigate("/board")}
                    class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-ink-2 hover:border-accent hover:text-accent-ink"
                  >
                    Task: {t.title.slice(0, 28)}
                  </button>
                {/each}
                {#each linkedDecisions as d (d.slug)}
                  <button
                    type="button"
                    onclick={() => app.navigate("/visual")}
                    class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-ink-2 hover:border-accent hover:text-accent-ink"
                  >
                    ADR: {(d.title || d.slug).slice(0, 28)}
                  </button>
                {/each}
              </div>
            {/if}
            <MarkdownEditor
              value={app.studioDraft}
              ariaLabel="Markdown draft editor"
              onchange={(next) => (app.studioDraft = next)}
            />
          </div>
        </Pane>

        <PaneResizer class="taku-resizer" />

        <Pane defaultSize={38} minSize={28} class="flex min-w-0 flex-col bg-sunken">
          <Tabs.Root
            value={normalizePlatform(platform)}
            onValueChange={(v) => {
              platform = v;
            }}
            class="flex h-full flex-col"
          >
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-canvas/85 px-4 py-2">
              <Tabs.List class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
                {#each ["linkedin", "x", "reddit", "blog"] as const as tab (tab)}
                  <Tabs.Trigger
                    value={tab}
                    class="cursor-pointer rounded-[4px] px-2.5 py-1 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
                  >
                    {tab === "linkedin" ? "LinkedIn" : tab === "x" ? "X" : tab === "reddit" ? "Reddit" : "Blog"}
                  </Tabs.Trigger>
                {/each}
              </Tabs.List>

              <div class="flex flex-wrap items-center gap-3 font-code text-[11px] text-muted tabular-nums">
                {#if app.personas.length > 1}
                  <select
                    value={app.activePersonaId || app.profile.id}
                    onchange={(e) => app.setActivePersona(e.currentTarget.value)}
                    aria-label="Author persona"
                    class="h-6 cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 font-code text-[11px] text-ink"
                  >
                    {#each app.personas as persona (persona.id)}
                      <option value={persona.id}>{persona.name}</option>
                    {/each}
                  </select>
                {/if}
                <span><NumberFlow value={liLint.chars} /> chars</span>
                <span>{localWordCount}w</span>
                <span>{localReadMins}m read</span>
                <button
                  type="button"
                  onclick={() => {
                    showCritique = !showCritique;
                  }}
                  class={cn(
                    "cursor-pointer rounded-[4px] border px-2 py-0.5 font-code text-[11px] font-medium transition-colors duration-100",
                    showCritique
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-rule bg-surface text-ink-2 hover:border-rule-strong hover:text-ink",
                  )}
                >
                  Critique {scorecard.total}
                </button>
              </div>
            </div>

            <div class="flex-1 space-y-4 overflow-y-auto p-6">
              {#if showCritique}
                <div class="mx-auto max-w-[520px] space-y-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-4 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <span class="font-medium text-ink">Critique &amp; A/B Tester</span>
                      <Badge variant={scorecard.total >= 75 ? "ok" : scorecard.total >= 55 ? "warn" : "danger"}>
                        {scorecard.total}/100
                      </Badge>
                    </div>
                    <button
                      type="button"
                      onclick={() => (showCritique = false)}
                      class="cursor-pointer font-code text-[11px] text-muted hover:text-ink"
                    >
                      hide
                    </button>
                  </div>

                  <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {#each scorecard.axes as axis (axis.name)}
                      <div class="space-y-1">
                        <div class="flex items-center justify-between font-code text-[10px] text-muted tabular-nums">
                          <span>{axis.name}</span>
                          <span class="text-ink">{axis.score}</span>
                        </div>
                        <div class="h-1.5 overflow-hidden rounded-full bg-sunken">
                          <div
                            class={cn(
                              "h-full rounded-full transition-[width] duration-150",
                              axis.score >= 75 ? "bg-ok" : axis.score >= 55 ? "bg-warn" : "bg-danger",
                            )}
                            style="width: {axis.score}%"
                          ></div>
                        </div>
                      </div>
                    {/each}
                  </div>

                  <div class="grid gap-2 sm:grid-cols-3">
                    {#each scorecard.personas as p (p.persona)}
                      <div class="rounded-[var(--radius-control)] border border-rule bg-sunken p-2.5">
                        <div class="flex items-center justify-between gap-1">
                          <span class="text-[11px] font-medium text-ink">{p.persona}</span>
                          <span class="font-code text-[11px] text-muted tabular-nums">{p.score}</span>
                        </div>
                        <div class="mt-0.5 text-[11px] text-ink-2">{p.verdict}</div>
                        <div class="mt-1 text-[10px] leading-snug text-muted">{p.issue}</div>
                      </div>
                    {/each}
                  </div>

                  {#if scorecard.findings.length > 0}
                    <ul class="space-y-1 rounded-[var(--radius-control)] bg-warn-soft px-3 py-2 font-code text-[11px] text-warn">
                      {#each scorecard.findings as finding (finding)}
                        <li>{finding}</li>
                      {/each}
                    </ul>
                  {/if}

                  <div class="space-y-1.5 border-t border-rule pt-3">
                    <div class="font-code text-[10px] text-muted">
                      A/B Hooks (1-click replace line 1)
                    </div>
                    {#each hookVariations as v (v.id)}
                      <div class="flex items-start justify-between gap-2 rounded-[var(--radius-control)] border border-rule bg-canvas px-2.5 py-2">
                        <div class="min-w-0">
                          <div class="font-code text-[10px] text-muted">{v.label}</div>
                          <div class="mt-0.5 text-[11px] leading-snug text-ink">{v.hook}</div>
                        </div>
                        <button
                          type="button"
                          onclick={() => applyHook(v.hook)}
                          class="shrink-0 cursor-pointer rounded-[4px] border border-accent/40 bg-accent-soft px-2 py-1 font-code text-[10px] font-medium text-accent-ink hover:opacity-90"
                        >
                          Apply hook
                        </button>
                      </div>
                    {/each}
                  </div>
                </div>
              {/if}
              {#if lintResult && (lintResult.warnings.length > 0 || lintResult.ai_cliches.length > 0)}
                <div class="mx-auto max-w-[520px] space-y-1.5 rounded-[var(--radius-control)] bg-warn-soft px-3.5 py-2.5 font-code text-[11px] text-warn">
                  <div class="flex items-center justify-between">
                    <span>Prose lint ({lintResult.words} words)</span>
                    <button
                      type="button"
                      onclick={() => (lintResult = null)}
                      class="cursor-pointer underline"
                    >
                      dismiss
                    </button>
                  </div>
                  {#each lintResult.ai_cliches as c (c)}
                    <div>AI cliché: {c}</div>
                  {/each}
                  {#each lintResult.warnings as w (w)}
                    <div>{w}</div>
                  {/each}
                </div>
              {/if}

              <Tabs.Content value="linkedin" class="mx-auto max-w-[480px] space-y-3">
                <div class="space-y-4 rounded-[var(--radius-panel)] border border-rule bg-surface p-5 shadow-[var(--shadow-panel)]">
                  <div class="flex items-start gap-3">
                    <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft font-editorial text-sm font-medium text-accent-ink">
                      {app.profile.initials || "SA"}
                    </div>
                    <div class="min-w-0 leading-tight">
                      <div class="text-sm font-medium text-ink">{app.profile.name}</div>
                      <div class="mt-0.5 truncate text-xs text-muted">
                        {app.profile.headline}
                      </div>
                      <div class="mt-0.5 font-code text-[10px] text-muted">Just now</div>
                    </div>
                  </div>

                  <div class="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                    {#if liLint.overFold && !liExpanded}
                      <span>{cleanBody.slice(0, liLint.foldIndex)}</span>
                      <span class="my-2 block border-t border-dashed border-warn/60 pt-1 font-code text-[10px] text-warn">
                        210-char fold cutoff
                      </span>
                      <button
                        type="button"
                        onclick={() => (liExpanded = true)}
                        class="cursor-pointer font-code text-xs text-accent-ink hover:underline"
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
                          {app.profile.initials || "SA"}
                        </div>
                        {#if idx < xThread.length - 1}
                          <div class="my-1.5 w-px flex-1 bg-rule"></div>
                        {/if}
                      </div>
                      <div class="min-w-0 flex-1 pb-4">
                        <div class="flex items-baseline gap-2 text-xs">
                          <span class="font-medium text-ink">{app.profile.name}</span>
                          <span class="font-code text-muted">{app.profile.handle}</span>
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
                    <span>{app.profile.subreddit}</span>
                    <span>{app.profile.reddit_user}</span>
                  </div>
                  <h2 class="font-editorial text-xl font-medium text-ink">{draftTitle}</h2>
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
                  <div class="flex items-center justify-between font-code text-[11px] text-muted">
                    <span>{app.profile.blog_domain}</span>
                    <Badge variant="muted">{platform}</Badge>
                  </div>
                  <h2 class="font-editorial text-2xl font-medium text-ink">{draftTitle}</h2>
                  <div class="taku-markdown space-y-3 text-sm leading-relaxed text-ink-2">
                    <SvelteMarkdown source={cleanBody} />
                  </div>
                </article>
              </Tabs.Content>
            </div>
          </Tabs.Root>
        </Pane>
      </PaneGroup>
    </div>
  {/if}
</div>
