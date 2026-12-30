<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Dialog } from "bits-ui";
  import {
    ExternalLink,
    Loader2,
    Mic,
    MicOff,
    Plus,
    Save,
    Search,
    Trash2,
    X,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import Textarea from "../components/ui/Textarea.svelte";
  import {
    type LibraryNote,
    type SearchHit,
    deleteLibraryNote,
    fetchLibrary,
    fetchLibraryNote,
    saveLibraryNote,
    searchVault,
    slugifyTitle,
  } from "../lib/api";
  import { obsidianUrl } from "../lib/obsidian";

  let query = $state("");
  let hits = $state<SearchHit[]>([]);
  let searching = $state(false);
  let searchedQuery = $state("");
  let statusNote = $state("");

  let notes = $state<LibraryNote[]>([]);
  let notesOffline = $state(false);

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

  async function loadNotes() {
    const res = await fetchLibrary();
    if (res.ok) {
      notes = res.data;
      notesOffline = false;
    } else if (res.offline) {
      notesOffline = true;
    }
  }

  $effect(() => {
    void loadNotes();
  });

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
    noteTags = "";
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
      await loadNotes();
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Save failed (${res.status})`);
  }

  async function handleDeleteNote() {
    if (!editingSlug || deletingNote) return;
    deletingNote = true;
    const res = await deleteLibraryNote(editingSlug);
    deletingNote = false;

    if (res.ok) {
      toast.success(`Deleted ${editingSlug}`);
      editorOpen = false;
      await loadNotes();
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Delete failed (${res.status})`);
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

<div class="space-y-10">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-6">
    <div class="space-y-2">
      <h1 class="font-editorial text-[28px] font-normal leading-[1.18] tracking-[-0.015em] text-ink">
        Knowledge Library
      </h1>
      <p class="text-sm text-muted">
        Markdown notes in ~/StudioVault/library indexed via SQLite FTS5 and qmd.
      </p>
    </div>

    <Button variant="accent" onclick={openNewNote}>
      <Plus class="h-3.5 w-3.5" strokeWidth={1.75} />
      <span>New Note</span>
    </Button>
  </header>

  <section class="space-y-5">
    <form onsubmit={(e) => void handleSearch(e)} class="flex items-center gap-2">
      <div class="relative flex-1">
        <Search
          class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          strokeWidth={1.75}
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
            class="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-120 hover:bg-raised hover:text-ink"
          >
            <X class="h-3.5 w-3.5" strokeWidth={1.75} />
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
      <p class="text-xs text-muted">
        <span class="font-code text-ink tabular-nums"><NumberFlow value={hits.length} /></span>
        {hits.length === 1 ? "result" : "results"} for "{searchedQuery}"
      </p>
    {/if}

    {#if hits.length > 0}
      <ul class="divide-y divide-rule border-t border-b border-rule">
        {#each hits as hit (hit.id)}
          <li>
            <button
              type="button"
              onclick={() => openSearchHit(hit)}
              class="w-full cursor-pointer space-y-2 px-1.5 py-5 text-left transition-colors duration-100 hover:bg-surface/65"
            >
              <div class="flex flex-wrap items-baseline justify-between gap-3">
                <h2 class="font-editorial text-xl font-normal leading-[1.28] tracking-[-0.01em] text-ink">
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
        <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Vault notes</h2>
        <span class="font-code text-[11px] text-muted tabular-nums">{notes.length} notes</span>
      </div>

      {#if notes.length > 0}
        <ul class="divide-y divide-rule border-t border-b border-rule">
          {#each notes as note (note.slug)}
            <li>
              <button
                type="button"
                onclick={() => void openNoteBySlug(note.slug, note)}
                class="w-full cursor-pointer space-y-1.5 px-1.5 py-4 text-left transition-colors duration-100 hover:bg-surface/65"
              >
                <div class="flex flex-wrap items-baseline justify-between gap-3">
                  <h3 class="font-editorial text-xl font-normal leading-[1.28] tracking-[-0.01em] text-ink">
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
              : "No library notes yet. Capture your first reference note."}
          </p>
          <Button variant="ghost" size="sm" onclick={openNewNote}>
            <Plus class="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>New Note</span>
          </Button>
        </div>
      {/if}
    </section>

    <footer class="grid gap-6 border-t border-rule pt-6 sm:grid-cols-3">
      <div class="space-y-1">
        <h2 class="text-xs font-medium text-ink">Portable Markdown</h2>
        <p class="text-xs leading-relaxed text-muted">
          Preserve original URLs and track dead links in plain Markdown files.
        </p>
      </div>
      <div class="space-y-1">
        <h2 class="text-xs font-medium text-ink">Kept bridge</h2>
        <p class="text-xs leading-relaxed text-muted">
          Read-only bridge to Kept for saved social posts and reference threads.
        </p>
      </div>
      <div class="space-y-1">
        <h2 class="text-xs font-medium text-ink">Rebuildable index</h2>
        <p class="text-xs leading-relaxed text-muted">
          Zero bulk video downloads or opaque binary databases.
        </p>
      </div>
    </footer>
  {/if}
</div>

<Dialog.Root bind:open={editorOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[520px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <Dialog.Title class="font-editorial text-xl font-normal tracking-[-0.01em] text-ink">
          {editingSlug ? "Edit library note" : "New library note"}
        </Dialog.Title>
        <div class="flex items-center gap-2">
          {#if editingSlug}
            <a
              href={obsidianUrl(`library/${editingSlug}.md`)}
              class="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-xs text-muted transition-colors duration-120 hover:bg-raised hover:text-ink"
            >
              <ExternalLink class="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Obsidian</span>
            </a>
          {/if}
          <Dialog.Close
            class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-120 hover:bg-raised hover:text-ink"
            aria-label="Close note editor"
          >
            <X class="h-4 w-4" strokeWidth={1.75} />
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
                class="inline-flex cursor-pointer items-center gap-1 rounded-[4px] px-2 py-0.5 text-xs text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"
              >
                {#if listening}
                  <MicOff class="h-3 w-3 text-accent" strokeWidth={1.75} />
                  <span class="text-accent-ink">Stop dictation</span>
                {:else}
                  <Mic class="h-3 w-3" strokeWidth={1.75} />
                  <span>Dictate</span>
                {/if}
              </button>
            {/if}
          </div>
          <Textarea
            id="lib-body"
            rows={12}
            surface="sunken"
            bind:value={noteBody}
            placeholder="Write key takeaways, quotes, or links..."
            class="min-h-[240px] flex-1 font-code text-xs"
          />
        </div>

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
                <Trash2 class="h-3.5 w-3.5" strokeWidth={1.75} />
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
              <Save class="h-3.5 w-3.5" strokeWidth={1.75} />
            {/if}
            <span>{savingNote ? "Saving..." : "Save Note"}</span>
          </Button>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
