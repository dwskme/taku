<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Dialog, Tabs } from "bits-ui";
  import {
    BookOpen,
    Code2,
    Copy,
    ExternalLink,
    FileUp,
    Loader2,
    Mic,
    MicOff,
    Network,
    Plus,
    Rss,
    Save,
    Scissors,
    Search,
    Sparkles,
    Trash2,
    X,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import Textarea from "../components/ui/Textarea.svelte";
  import {
    type GraphNode,
    type LibraryNote,
    type RssFeed,
    type RssItem,
    type SearchHit,
    type SnippetRecord,
    type VaultGraphResponse,
    addRssFeed,
    clipUrl,
    deleteLibraryNote,
    deleteRssFeed,
    deleteSnippet,
    fetchGraphStats,
    fetchLibrary,
    fetchLibraryNote,
    fetchRssFeeds,
    fetchRssItems,
    fetchSnippets,
    fetchVaultGraph,
    ingestLibraryText,
    saveLibraryNote,
    saveSnippet,
    searchVault,
    slugifyTitle,
  } from "../lib/api";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";

  let activeTab = $state("notes");

  // Web Clipper state
  let clipInputUrl = $state("");
  let clipTagsText = $state("");
  let clipping = $state(false);

  // Search & Notes state
  let query = $state("");
  let hits = $state<SearchHit[]>([]);
  let searching = $state(false);
  let searchedQuery = $state("");
  let statusNote = $state("");
  let notes = $state<LibraryNote[]>([]);
  let notesOffline = $state(false);
  let showAllProjects = $state(false);

  $effect(() => {
    void app.activeProject;
    showAllProjects = false;
  });

  const isProjectScoped = $derived(Boolean(app.activeProject.trim()) && !showAllProjects);

  function noteMatchesProject(note: LibraryNote, projLower: string): boolean {
    if ((note.tags ?? []).some((t) => t.trim().toLowerCase() === projLower)) return true;
    if (note.slug.toLowerCase().includes(projLower)) return true;
    if ((note.title ?? "").toLowerCase().includes(projLower)) return true;
    if ((note.body ?? "").toLowerCase().includes(`[[${projLower}]]`)) return true;
    return false;
  }

  const visibleNotes = $derived.by(() => {
    const proj = app.activeProject.trim().toLowerCase();
    if (!proj || showAllProjects) return notes;
    return notes.filter((note) => noteMatchesProject(note, proj));
  });

  const visibleHits = $derived.by(() => {
    const proj = app.activeProject.trim().toLowerCase();
    if (!proj || showAllProjects) return hits;
    return hits.filter((hit) => {
      const path = hit.path.toLowerCase();
      return (
        path === `projects/${proj}.md` ||
        path.includes(proj) ||
        (hit.title ?? "").toLowerCase().includes(proj) ||
        (hit.snippet ?? "").toLowerCase().includes(proj)
      );
    });
  });

  // Local PDF / Screenshot preview state
  let localFileUrl = $state<string | null>(null);
  let localFileName = $state("");
  let localFileKind = $state<"pdf" | "image" | null>(null);

  // RSS Inbox state
  let feeds = $state<RssFeed[]>([]);
  let rssItems = $state<RssItem[]>([]);
  let newFeedUrl = $state("");
  let addingFeed = $state(false);

  // Snippets & Prompts state
  let snippets = $state<SnippetRecord[]>([]);
  let newSnipTitle = $state("");
  let newSnipKind = $state("prompt");
  let newSnipBody = $state("");
  let savingSnip = $state(false);

  // Knowledge Graph state
  let graph = $state<VaultGraphResponse>({ nodes: [], edges: [], backlinks: {} });
  let graphStats = $state<{ nodes: number; edges: number } | null>(null);
  let ingestTitle = $state("");
  let ingestUrl = $state("");
  let ingestText = $state("");
  let ingesting = $state(false);

  $effect(() => {
    void fetchGraphStats().then((res) => {
      if (res.ok) graphStats = { nodes: res.data.nodes, edges: res.data.edges };
    });
  });

  async function handleQuickIngest(e: SubmitEvent) {
    e.preventDefault();
    if (!ingestTitle.trim() || !ingestText.trim()) return;
    ingesting = true;
    const res = await ingestLibraryText({
      title: ingestTitle.trim(),
      source_url: ingestUrl.trim() || undefined,
      text: ingestText.trim(),
    });
    ingesting = false;
    if (res.ok) {
      ingestTitle = "";
      ingestUrl = "";
      ingestText = "";
      toast.success(`Ingested "${res.data.note.title}"`);
      await loadAll();
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Ingest failed (${res.status})`);
    }
  }

  // Slide-over note editor
  let editorOpen = $state(false);
  let editingSlug = $state<string | null>(null);
  let noteTitle = $state("");
  let noteUrl = $state("");
  let noteTags = $state("");
  let noteBody = $state("");
  let savingNote = $state(false);
  let deletingNote = $state(false);

  // Voice-to-Note
  let listening = $state(false);
  let speechSupported = $state(false);
  let recognitionRef: { stop: () => void } | null = null;

  $effect(() => {
    if (typeof window !== "undefined") {
      const w = window as unknown as Record<string, unknown>;
      speechSupported = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    }
  });

  async function loadAll() {
    const [notesRes, feedsRes, itemsRes, snipRes, graphRes] = await Promise.all([
      fetchLibrary(),
      fetchRssFeeds(),
      fetchRssItems(),
      fetchSnippets(),
      fetchVaultGraph(),
    ]);

    if (notesRes.ok) {
      notes = notesRes.data;
      notesOffline = false;
    } else if (notesRes.offline) {
      notesOffline = true;
    }
    if (feedsRes.ok) feeds = feedsRes.data;
    if (itemsRes.ok) {
      rssItems = Array.isArray(itemsRes.data) ? itemsRes.data : (itemsRes.data.items ?? []);
    }
    if (snipRes.ok) snippets = snipRes.data;
    if (graphRes.ok) graph = graphRes.data;
  }

  $effect(() => {
    void loadAll();
  });

  const graphLayout = $derived.by(() => {
    const proj = app.activeProject.trim().toLowerCase();
    const scoped = Boolean(proj) && !showAllProjects;
    const primaryIds = new Set<string>();
    const neighborIds = new Set<string>();

    if (scoped) {
      for (const n of graph.nodes) {
        const idLower = n.id.toLowerCase();
        const pathLower = n.path.toLowerCase();
        const titleLower = (n.title ?? "").toLowerCase();
        if (
          idLower === proj ||
          pathLower === `projects/${proj}.md` ||
          idLower === `projects/${proj}.md` ||
          titleLower === proj ||
          idLower.includes(proj)
        ) {
          primaryIds.add(n.id);
        }
      }
      for (const e of graph.edges) {
        if (primaryIds.has(e.source)) neighborIds.add(e.target);
        if (primaryIds.has(e.target)) neighborIds.add(e.source);
      }
    }

    const baseNodes = scoped
      ? graph.nodes.filter((n) => primaryIds.has(n.id) || neighborIds.has(n.id))
      : graph.nodes;
    const nodes = baseNodes.slice(0, 36);
    const cx = 360;
    const cy = 200;
    const r = 148;
    const positioned = nodes.map((n, i) => {
      const angle = (i / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
      return {
        ...n,
        isPrimary: scoped && primaryIds.has(n.id),
        x: cx + Math.cos(angle) * r,
        y: cy + Math.sin(angle) * r,
      };
    });
    const byId = new Map(positioned.map((p) => [p.id, p]));
    const edges = graph.edges
      .map((e) => {
        const s = byId.get(e.source);
        const t = byId.get(e.target);
        if (!s || !t) return null;
        return {
          ...e,
          highlighted: scoped && (primaryIds.has(e.source) || primaryIds.has(e.target)),
          x1: s.x,
          y1: s.y,
          x2: t.x,
          y2: t.y,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    return { nodes: positioned, edges };
  });

  const activeBacklinks = $derived.by(() => {
    if (!editingSlug) return [];
    const pathKey = `library/${editingSlug}.md`;
    return graph.backlinks[editingSlug] ?? graph.backlinks[pathKey] ?? [];
  });

  async function handleClip(e: SubmitEvent) {
    e.preventDefault();
    const url = clipInputUrl.trim();
    if (!url || clipping) return;
    clipping = true;
    const tags = clipTagsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await clipUrl(url, tags.length > 0 ? tags : undefined);
    clipping = false;

    if (res.ok) {
      clipInputUrl = "";
      clipTagsText = "";
      toast.success(`Clipped ${res.data.title || res.data.slug}`);
      await loadAll();
      return;
    }
    if (res.offline) toast.info("Backend offline");
    else toast.error(`Clip failed (${res.status}): ${res.error}`);
  }

  async function handleClipRssItem(item: RssItem) {
    const res = await clipUrl(item.link, ["rss"]);
    if (res.ok) {
      toast.success(`Clipped ${res.data.title}`);
      await loadAll();
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Clip failed (${res.status})`);
    }
  }

  async function handleAddFeed(e: SubmitEvent) {
    e.preventDefault();
    if (!newFeedUrl.trim() || addingFeed) return;
    addingFeed = true;
    const res = await addRssFeed(newFeedUrl.trim());
    addingFeed = false;
    if (res.ok) {
      newFeedUrl = "";
      toast.success("Subscribed to RSS feed");
      await loadAll();
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Feed error (${res.status})`);
    }
  }

  async function handleDeleteFeed(feed: RssFeed) {
    const res = await deleteRssFeed(feed.id || feed.url);
    if (res.ok) {
      feeds = feeds.filter((f) => f.url !== feed.url);
      toast.success("Removed feed");
    }
  }

  async function handleSaveSnippet(e: SubmitEvent) {
    e.preventDefault();
    if (!newSnipTitle.trim() || !newSnipBody.trim() || savingSnip) return;
    savingSnip = true;
    const res = await saveSnippet({
      title: newSnipTitle.trim(),
      kind: newSnipKind,
      body: newSnipBody.trim(),
    });
    savingSnip = false;
    if (res.ok) {
      newSnipTitle = "";
      newSnipBody = "";
      toast.success(`Saved snippet ${res.data.title}`);
      await loadAll();
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  async function handleDeleteSnippet(slug: string) {
    const res = await deleteSnippet(slug);
    if (res.ok) {
      snippets = snippets.filter((s) => s.slug !== slug);
      toast.success("Deleted snippet");
    }
  }

  function handleLocalFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (localFileUrl) URL.revokeObjectURL(localFileUrl);
    localFileUrl = URL.createObjectURL(file);
    localFileName = file.name;
    localFileKind = file.type.includes("pdf") || file.name.endsWith(".pdf") ? "pdf" : "image";
  }

  function openGraphNode(node: GraphNode) {
    if (node.kind === "library" || node.path.startsWith("library/")) {
      const slug = node.path.replace(/^library\//, "").replace(/\.md$/, "");
      void openNoteBySlug(slug);
    } else if (node.kind === "project" || node.path.startsWith("projects/")) {
      const slug = node.path.replace(/^projects\//, "").replace(/\.md$/, "");
      app.navigate(`/projects/${slug}`);
    } else {
      window.location.href = obsidianUrl(node.path);
    }
  }

  async function handleSearch(e: SubmitEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) {
      hits = [];
      searchedQuery = "";
      statusNote = "";
      return;
    }
    searching = true;
    statusNote = "Searching vault FTS5 index...";
    const res = await searchVault(q);
    searching = false;

    if (res.ok) {
      hits = res.data.hits;
      searchedQuery = res.data.query;
      statusNote = "";
      return;
    }

    hits = [];
    searchedQuery = "";
    if (res.offline) {
      statusNote = "Backend offline. Start taku-backend on 127.0.0.1:4177 for live FTS5 search.";
      return;
    }
    statusNote = `Search error (${res.status}): ${res.error}`;
  }

  function clearSearch() {
    query = "";
    hits = [];
    searchedQuery = "";
    statusNote = "";
  }

  function openNewNote() {
    editingSlug = null;
    noteTitle = "";
    noteUrl = "";
    noteTags = app.activeProject || "";
    noteBody = "";
    editorOpen = true;
  }

  async function openNoteBySlug(slug: string, fallback?: LibraryNote) {
    editingSlug = slug;
    if (fallback) {
      noteTitle = fallback.title || fallback.slug;
      noteUrl = fallback.url || "";
      noteTags = (fallback.tags ?? []).join(", ");
      noteBody = fallback.body || "";
    }
    editorOpen = true;

    const res = await fetchLibraryNote(slug);
    if (res.ok) {
      noteTitle = res.data.title || res.data.slug;
      noteUrl = res.data.url || "";
      noteTags = (res.data.tags ?? []).join(", ");
      noteBody = res.data.body || "";
    }
  }

  function openSearchHit(hit: SearchHit) {
    const match = hit.path.match(/^library\/([^/]+)\.md$/);
    if (match) {
      void openNoteBySlug(match[1]);
    } else {
      window.location.href = obsidianUrl(hit.path);
    }
  }

  async function handleSaveNote(e: SubmitEvent) {
    e.preventDefault();
    if (savingNote || !noteTitle.trim()) return;
    savingNote = true;
    const slug = editingSlug || slugifyTitle(noteTitle);
    const res = await saveLibraryNote(slug, {
      slug,
      title: noteTitle.trim(),
      url: noteUrl.trim() || undefined,
      tags: noteTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      body: noteBody,
    });
    savingNote = false;

    if (res.ok) {
      editingSlug = res.data.slug;
      toast.success(`Saved ${res.data.path || `library/${res.data.slug}.md`}`);
      editorOpen = false;
      await loadAll();
      return;
    }
    if (res.offline) toast.info("Backend offline");
    else toast.error(`Save failed (${res.status})`);
  }

  async function handleDeleteNote() {
    if (!editingSlug || deletingNote) return;
    deletingNote = true;
    const res = await deleteLibraryNote(editingSlug);
    deletingNote = false;
    if (res.ok) {
      toast.success(`Deleted ${editingSlug}`);
      editorOpen = false;
      await loadAll();
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Delete failed (${res.status})`);
    }
  }

  function toggleVoiceNote() {
    if (listening && recognitionRef) {
      recognitionRef.stop();
      listening = false;
      return;
    }
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechCtor) {
      toast.info("Voice capture unavailable in this browser.");
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        noteBody = noteBody ? `${noteBody}\n${transcript}` : transcript;
      }
    };
    rec.onerror = () => {
      listening = false;
    };
    rec.onend = () => {
      listening = false;
      recognitionRef = null;
    };
    recognitionRef = rec;
    listening = true;
    rec.start();
  }
</script>

<div class="space-y-8">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-6">
    <div class="space-y-1.5">
      <h1 class="font-editorial text-[28px] font-medium leading-[1.16] tracking-[-0.02em] text-ink">
        Knowledge Library
      </h1>
      <p class="text-sm text-muted">
        Web clipper, RSS inbox, reusable snippets, and backlink graph over ~/StudioVault/library.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      {#if app.activeProject.trim()}
        <Button
          variant={showAllProjects ? "default" : "ghost"}
          size="sm"
          onclick={() => (showAllProjects = !showAllProjects)}
        >
          <span>{showAllProjects ? `Filter: ${app.activeProject}` : "Show all"}</span>
        </Button>
      {/if}
      <Button variant="accent" onclick={openNewNote}>
        <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>New Note</span>
      </Button>
    </div>
  </header>

  <form
    onsubmit={(e) => void handleClip(e)}
    class="flex flex-wrap items-center gap-2 rounded-[var(--radius-panel)] border border-rule bg-surface p-3 shadow-[var(--shadow-panel)]"
  >
    <div class="relative min-w-[220px] flex-1">
      <Scissors
        class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-accent"
        strokeWidth={1.85}
      />
      <Input
        type="url"
        surface="sunken"
        bind:value={clipInputUrl}
        placeholder="Paste any article URL to clip cleanly into Markdown..."
        aria-label="Clip URL"
        class="h-8.5 pl-9 font-code text-xs"
      />
    </div>
    <Input
      surface="sunken"
      bind:value={clipTagsText}
      placeholder="tags (optional)"
      aria-label="Clip tags"
      class="h-8.5 w-36 font-code text-xs"
    />
    <Button type="submit" variant="default" size="sm" loading={clipping} class="h-8.5 px-3">
      {#if clipping}
        <Loader2 class="h-3.5 w-3.5 animate-spin" />
      {:else}
        <Scissors class="h-3.5 w-3.5" strokeWidth={1.85} />
      {/if}
      <span>{clipping ? "Clipping..." : "Clip URL"}</span>
    </Button>
  </form>

  <Tabs.Root bind:value={activeTab} class="space-y-6">
    <Tabs.List class="inline-flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-1">
      <Tabs.Trigger
        value="notes"
        class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        <BookOpen class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>Notes ({visibleNotes.length})</span>
      </Tabs.Trigger>
      <Tabs.Trigger
        value="rss"
        class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        <Rss class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>RSS Inbox ({rssItems.length})</span>
      </Tabs.Trigger>
      <Tabs.Trigger
        value="snippets"
        class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        <Code2 class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>Snippets & Prompts ({snippets.length})</span>
      </Tabs.Trigger>
      <Tabs.Trigger
        value="graph"
        class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        <Network class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>
          Knowledge Graph ({graphStats ? `${graphStats.nodes} / ${graphStats.edges}` : graph.nodes.length})
        </span>
      </Tabs.Trigger>
    </Tabs.List>

    <Tabs.Content value="notes" class="space-y-8">
      <form
        onsubmit={(e) => void handleQuickIngest(e)}
        class="space-y-2 rounded-[var(--radius-panel)] border border-rule bg-surface p-3.5 text-xs"
      >
        <div class="flex flex-wrap items-center gap-2">
          <Input
            surface="sunken"
            bind:value={ingestTitle}
            placeholder="Quick ingest note title..."
            aria-label="Ingest note title"
            class="h-8 min-w-[180px] flex-1 text-xs"
          />
          <Input
            surface="sunken"
            bind:value={ingestUrl}
            placeholder="Optional source URL"
            aria-label="Ingest source URL"
            class="h-8 min-w-[180px] flex-1 text-xs"
          />
          <Button type="submit" variant="default" size="sm" loading={ingesting}>
            <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Ingest</span>
          </Button>
        </div>
        <Textarea
          rows={2}
          surface="sunken"
          bind:value={ingestText}
          placeholder="Paste raw text or Markdown excerpt to save straight into library/ + FTS5..."
          aria-label="Ingest note body"
        />
      </form>
      <section class="space-y-5">
        <form onsubmit={(e) => void handleSearch(e)} class="flex items-center gap-2">
          <div class="relative flex-1">
            <Search
              class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              strokeWidth={1.85}
            />
            <Input
              type="search"
              surface="surface"
              bind:value={query}
              placeholder="Search vault notes, decisions, and references..."
              aria-label="Search vault notes"
              class="h-11 border-rule-strong pl-10 pr-10 text-sm"
            />
            {#if query}
              <button
                type="button"
                onclick={clearSearch}
                aria-label="Clear search"
                class="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
              >
                <X class="h-3.5 w-3.5" strokeWidth={1.85} />
              </button>
            {/if}
          </div>
          <Button type="submit" variant="primary" loading={searching} class="h-11 px-5">
            {#if searching}
              <Loader2 class="h-4 w-4 animate-spin" />
            {/if}
            <span>{searching ? "Searching..." : "Search"}</span>
          </Button>
        </form>

        {#if statusNote}
          <p class="text-xs text-muted">{statusNote}</p>
        {:else if searchedQuery}
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <p>
              <span class="font-code text-ink tabular-nums"><NumberFlow value={visibleHits.length} /></span>
              {visibleHits.length === 1 ? "result" : "results"} for "{searchedQuery}"
              {#if isProjectScoped}
                <span>in {app.activeProject}</span>
              {/if}
            </p>
            {#if isProjectScoped && visibleHits.length < hits.length}
              <Button variant="ghost" size="sm" onclick={() => (showAllProjects = true)}>
                <span>Show all</span>
              </Button>
            {/if}
          </div>
        {/if}

        {#if visibleHits.length > 0}
          <ul class="divide-y divide-rule border-t border-b border-rule">
            {#each visibleHits as hit (hit.id)}
              <li>
                <button
                  type="button"
                  onclick={() => openSearchHit(hit)}
                  class="w-full cursor-pointer space-y-2 px-1.5 py-5 text-left transition-colors duration-100 hover:bg-surface/65"
                >
                  <div class="flex flex-wrap items-baseline justify-between gap-3">
                    <h2 class="font-editorial text-xl font-medium leading-[1.28] text-ink">
                      {hit.title || hit.path}
                    </h2>
                    <div class="flex items-center gap-2.5">
                      <Badge variant="muted">{hit.kind}</Badge>
                      <span class="font-code text-[11px] text-muted">{hit.path}</span>
                    </div>
                  </div>
                  {#if hit.snippet}
                    <p class="max-w-[62ch] text-sm leading-relaxed text-ink-2">{hit.snippet}</p>
                  {/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      {#if !searchedQuery}
        <section class="space-y-4">
          <div class="flex items-baseline justify-between gap-2">
            <div class="flex items-baseline gap-2">
              <h2 class="text-sm font-medium text-ink">Vault notes</h2>
              {#if isProjectScoped}
                <Badge variant="accent">{app.activeProject}</Badge>
              {/if}
            </div>
            <div class="flex items-center gap-2">
              <span class="font-code text-[11px] text-muted tabular-nums">{visibleNotes.length} notes</span>
              {#if isProjectScoped && visibleNotes.length < notes.length}
                <button
                  type="button"
                  onclick={() => (showAllProjects = true)}
                  class="cursor-pointer font-code text-[11px] text-accent-ink hover:underline"
                >
                  Show all
                </button>
              {/if}
            </div>
          </div>

          {#if visibleNotes.length > 0}
            <ul class="divide-y divide-rule border-t border-b border-rule">
              {#each visibleNotes as note (note.slug)}
                <li>
                  <button
                    type="button"
                    onclick={() => void openNoteBySlug(note.slug, note)}
                    class="w-full cursor-pointer space-y-1.5 px-1.5 py-4 text-left transition-colors duration-100 hover:bg-surface/65"
                  >
                    <div class="flex flex-wrap items-baseline justify-between gap-3">
                      <h3 class="font-editorial text-xl font-medium text-ink">
                        {note.title || note.slug}
                      </h3>
                      <div class="flex flex-wrap items-center gap-2">
                        {#each (note.tags ?? []).slice(0, 3) as tag (tag)}
                          <Badge variant="muted">{tag}</Badge>
                        {/each}
                        <span class="font-code text-[11px] text-muted">{note.path}</span>
                      </div>
                    </div>
                    {#if note.body}
                      <p class="line-clamp-2 max-w-[62ch] text-sm leading-relaxed text-ink-2">
                        {note.body}
                      </p>
                    {/if}
                  </button>
                </li>
              {/each}
            </ul>
          {:else}
            <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-5">
              <p class="text-sm text-muted">
                {notesOffline
                  ? "Start taku-backend to browse and edit notes in ~/StudioVault/library."
                  : isProjectScoped && notes.length > 0
                    ? `No notes matched "${app.activeProject}".`
                    : "No library notes yet. Clip a URL or capture your first reference note."}
              </p>
              <div class="flex items-center gap-2">
                {#if isProjectScoped && notes.length > 0}
                  <Button variant="default" size="sm" onclick={() => (showAllProjects = true)}>
                    <span>Show all</span>
                  </Button>
                {/if}
                <Button variant="ghost" size="sm" onclick={openNewNote}>
                  <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
                  <span>New Note</span>
                </Button>
              </div>
            </div>
          {/if}
        </section>

        <section class="space-y-3 border-t border-rule pt-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-medium text-ink">Local PDF & Screenshot Viewer</h2>
              <p class="text-xs text-muted">
                Inspect a local PDF or screenshot offline right inside Library without uploading anywhere.
              </p>
            </div>
            <label class="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-rule-strong bg-raised/70 px-3 text-xs font-medium text-ink hover:bg-raised">
              <FileUp class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
              <span>Open PDF or Image</span>
              <input
                type="file"
                accept=".pdf,image/*"
                onchange={handleLocalFile}
                class="sr-only"
              />
            </label>
          </div>

          {#if localFileUrl}
            <div class="space-y-2 rounded-[var(--radius-panel)] border border-rule bg-surface p-4 shadow-[var(--shadow-panel)]">
              <div class="flex items-center justify-between font-code text-xs text-muted">
                <span>{localFileName}</span>
                <button
                  type="button"
                  onclick={() => {
                    if (localFileUrl) URL.revokeObjectURL(localFileUrl);
                    localFileUrl = null;
                  }}
                  class="cursor-pointer text-xs text-accent-ink hover:underline"
                >
                  Close preview
                </button>
              </div>
              {#if localFileKind === "pdf"}
                <iframe
                  src={localFileUrl}
                  title={localFileName}
                  class="h-[440px] w-full rounded-[4px] border border-rule bg-sunken"
                ></iframe>
              {:else}
                <img
                  src={localFileUrl}
                  alt={localFileName}
                  class="max-h-[420px] w-full rounded-[4px] bg-sunken object-contain p-2"
                />
              {/if}
            </div>
          {/if}
        </section>
      {/if}
    </Tabs.Content>

    <Tabs.Content value="rss" class="space-y-6">
      <form onsubmit={(e) => void handleAddFeed(e)} class="flex max-w-xl items-center gap-2">
        <Input
          type="url"
          surface="surface"
          bind:value={newFeedUrl}
          placeholder="https://blog.example.com/rss.xml"
          aria-label="RSS feed URL"
          class="flex-1 font-code text-xs"
        />
        <Button type="submit" variant="accent" size="sm" loading={addingFeed} class="h-9 px-3.5">
          <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Add Feed</span>
        </Button>
      </form>

      {#if feeds.length > 0}
        <div class="flex flex-wrap gap-2">
          {#each feeds as feed (feed.url)}
            <div class="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-rule bg-surface px-3 py-1 text-xs">
              <span class="font-code text-ink-2">{feed.title || feed.url}</span>
              <button
                type="button"
                onclick={() => void handleDeleteFeed(feed)}
                aria-label="Remove feed"
                class="cursor-pointer text-muted hover:text-danger"
              >
                <X class="h-3 w-3" />
              </button>
            </div>
          {/each}
        </div>
      {/if}

      {#if rssItems.length > 0}
        <ul class="divide-y divide-rule border-t border-b border-rule">
          {#each rssItems as item (item.link)}
            <li class="flex flex-wrap items-center justify-between gap-3 py-4">
              <div class="min-w-0 space-y-1">
                <a
                  href={item.link}
                  target="_blank"
                  rel="noreferrer"
                  class="font-editorial text-lg font-medium text-ink hover:text-accent-ink"
                >
                  {item.title}
                </a>
                <div class="flex items-center gap-3 font-code text-[11px] text-muted">
                  {#if item.feed_title}
                    <span>{item.feed_title}</span>
                  {/if}
                  {#if item.published}
                    <span class="tabular-nums">{item.published.slice(0, 10)}</span>
                  {/if}
                </div>
              </div>
              <Button variant="default" size="sm" onclick={() => void handleClipRssItem(item)}>
                <Scissors class="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Clip</span>
              </Button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="border-t border-b border-rule py-5 text-sm text-muted">
          Add an RSS or Atom feed URL above to populate your calm reading inbox.
        </p>
      {/if}
    </Tabs.Content>

    <Tabs.Content value="snippets" class="space-y-6">
      <form
        onsubmit={(e) => void handleSaveSnippet(e)}
        class="space-y-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-4 shadow-[var(--shadow-panel)]"
      >
        <div class="flex flex-wrap items-center gap-2">
          <Input
            surface="sunken"
            bind:value={newSnipTitle}
            placeholder="Snippet or prompt playbook title..."
            class="min-w-[200px] flex-1 text-xs"
          />
          <select
            bind:value={newSnipKind}
            aria-label="Snippet kind"
            class="h-9 rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 font-code text-xs text-ink"
          >
            <option value="prompt">prompt</option>
            <option value="code">code</option>
            <option value="template">template</option>
          </select>
        </div>
        <Textarea
          rows={3}
          surface="sunken"
          bind:value={newSnipBody}
          placeholder="Reusable prompt instructions or code block..."
          class="font-code text-xs"
        />
        <Button type="submit" variant="accent" size="sm" loading={savingSnip}>
          <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Save Snippet</span>
        </Button>
      </form>

      {#if snippets.length > 0}
        <ul class="divide-y divide-rule border-t border-b border-rule">
          {#each snippets as sn (sn.slug)}
            <li class="space-y-2 py-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="font-editorial text-lg font-medium text-ink">{sn.title}</span>
                  {#if sn.kind}
                    <Badge variant="muted">{sn.kind}</Badge>
                  {/if}
                </div>
                <div class="flex items-center gap-1.5">
                  <Button
                    variant="default"
                    size="sm"
                    onclick={async () => {
                      await navigator.clipboard.writeText(sn.body);
                      toast.success("Copied snippet");
                    }}
                  >
                    <Copy class="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>Copy</span>
                  </Button>
                  <Button variant="ghost" size="sm" onclick={() => app.openAsk("", sn.body)}>
                    <Sparkles class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                    <span>Run in AI</span>
                  </Button>
                  <Button variant="danger" size="sm" onclick={() => void handleDeleteSnippet(sn.slug)}>
                    <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
                  </Button>
                </div>
              </div>
              <pre class="overflow-x-auto rounded-[var(--radius-control)] bg-sunken p-3 font-code text-xs text-ink-2">{sn.body}</pre>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="border-t border-b border-rule py-5 text-sm text-muted">
          No snippets or prompt playbooks saved yet.
        </p>
      {/if}
    </Tabs.Content>

    <Tabs.Content value="graph" class="space-y-4">
      <div class="canvas-dots rounded-[var(--radius-panel)] border border-rule p-4">
        {#if graphLayout.nodes.length === 0}
          <div class="flex flex-col items-center gap-3 py-12 text-center">
            <p class="text-sm text-muted">
              {isProjectScoped && graph.nodes.length > 0
                ? `No graph connections match "${app.activeProject}".`
                : "No vault nodes indexed yet. Add notes with [[wikilinks]] to visualize connections."}
            </p>
            {#if isProjectScoped && graph.nodes.length > 0}
              <Button variant="default" size="sm" onclick={() => (showAllProjects = true)}>
                <span>Show all</span>
              </Button>
            {/if}
          </div>
        {:else}
          <svg viewBox="0 0 720 400" class="h-[400px] w-full" role="img" aria-label="Vault knowledge graph">
            {#each graphLayout.edges as edge, i (i)}
              <line
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                stroke={edge.highlighted ? "var(--accent)" : "var(--rule-strong)"}
                stroke-width={edge.highlighted ? "1.75" : "1.25"}
              />
            {/each}
            {#each graphLayout.nodes as node (node.id)}
              <g
                role="button"
                tabindex="0"
                onclick={() => openGraphNode(node)}
                onkeydown={(e) => {
                  if (e.key === "Enter" || e.key === " ") openGraphNode(node);
                }}
                class="cursor-pointer"
              >
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={node.isPrimary ? 11 : 8}
                  fill={node.kind === "project"
                    ? "var(--accent)"
                    : node.kind === "library"
                      ? "var(--ok)"
                      : "var(--ink-2)"}
                  stroke="var(--bg)"
                  stroke-width="2"
                />
                <text
                  x={node.x}
                  y={node.y + 20}
                  text-anchor="middle"
                  fill="var(--ink)"
                  font-size="10"
                >
                  {node.title.slice(0, 18)}
                </text>
              </g>
            {/each}
          </svg>
        {/if}
      </div>
    </Tabs.Content>
  </Tabs.Root>
</div>

<Dialog.Root bind:open={editorOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[520px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <Dialog.Title class="font-editorial text-xl font-medium tracking-[-0.01em] text-ink">
          {editingSlug ? "Edit library note" : "New library note"}
        </Dialog.Title>
        <div class="flex items-center gap-2">
          {#if editingSlug}
            <a
              href={obsidianUrl(`library/${editingSlug}.md`)}
              class="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-xs text-muted hover:bg-raised hover:text-ink"
            >
              <ExternalLink class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Obsidian</span>
            </a>
          {/if}
          <Dialog.Close
            class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
            aria-label="Close note editor"
          >
            <X class="h-4 w-4" strokeWidth={1.85} />
          </Dialog.Close>
        </div>
      </div>

      <form
        onsubmit={(e) => void handleSaveNote(e)}
        class="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5"
      >
        <div class="space-y-1.5">
          <label for="lib-title" class="text-xs font-medium text-ink-2">Title</label>
          <Input
            id="lib-title"
            required
            surface="sunken"
            bind:value={noteTitle}
            placeholder="SQLite FTS5 ranking notes"
          />
        </div>

        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <label for="lib-url" class="text-xs font-medium text-ink-2">Source URL (optional)</label>
            <Input
              id="lib-url"
              type="url"
              surface="sunken"
              bind:value={noteUrl}
              placeholder="https://..."
              class="font-code text-xs"
            />
          </div>
          <div class="space-y-1.5">
            <label for="lib-tags" class="text-xs font-medium text-ink-2">Tags (comma-separated)</label>
            <Input
              id="lib-tags"
              surface="sunken"
              bind:value={noteTags}
              placeholder="sqlite, architecture"
              class="font-code text-xs"
            />
          </div>
        </div>

        <div class="flex flex-1 flex-col space-y-1.5">
          <div class="flex items-center justify-between">
            <label for="lib-body" class="text-xs font-medium text-ink-2">Markdown body</label>
            {#if speechSupported}
              <button
                type="button"
                onclick={toggleVoiceNote}
                class="inline-flex cursor-pointer items-center gap-1 rounded-[4px] px-2 py-0.5 text-xs text-muted hover:bg-raised hover:text-ink"
              >
                {#if listening}
                  <MicOff class="h-3 w-3 text-accent" strokeWidth={1.85} />
                  <span class="text-accent-ink">Stop dictation</span>
                {:else}
                  <Mic class="h-3 w-3" strokeWidth={1.85} />
                  <span>Dictate</span>
                {/if}
              </button>
            {/if}
          </div>
          <Textarea
            id="lib-body"
            rows={10}
            surface="sunken"
            bind:value={noteBody}
            placeholder="Write key takeaways, quotes, or [[wikilinks]]..."
            class="min-h-[200px] flex-1 font-code text-xs"
          />
        </div>

        {#if activeBacklinks.length > 0}
          <div class="space-y-1.5 border-t border-rule pt-3">
            <span class="text-xs font-medium text-muted">Backlinks ({activeBacklinks.length})</span>
            <div class="flex flex-wrap gap-1.5">
              {#each activeBacklinks as bl (bl)}
                <Badge variant="accent">{bl}</Badge>
              {/each}
            </div>
          </div>
        {/if}

        <div class="flex items-center justify-between gap-2 border-t border-rule pt-4">
          {#if editingSlug}
            <Button
              variant="danger"
              size="sm"
              loading={deletingNote}
              onclick={() => void handleDeleteNote()}
            >
              {#if deletingNote}
                <Loader2 class="h-3.5 w-3.5 animate-spin" />
              {:else}
                <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
              {/if}
              <span>Delete</span>
            </Button>
          {:else}
            <span></span>
          {/if}

          <Button type="submit" variant="accent" loading={savingNote}>
            {#if savingNote}
              <Loader2 class="h-3.5 w-3.5 animate-spin" />
            {:else}
              <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
            {/if}
            <span>{savingNote ? "Saving..." : "Save Note"}</span>
          </Button>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
