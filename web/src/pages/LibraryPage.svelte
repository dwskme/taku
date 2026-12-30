<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Search, X } from "lucide-svelte";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import { type SearchHit, searchVault } from "../lib/api";

  let query = $state("");
  let hits = $state<SearchHit[]>([]);
  let searching = $state(false);
  let searchedQuery = $state("");
  let statusNote = $state("");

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
</script>

<div class="space-y-8">
  <header class="space-y-2 border-b hairline pb-6">
    <div class="text-xs text-[var(--muted)]">Knowledge Library</div>
    <h1 class="font-editorial text-3xl font-normal">Link and reference archive.</h1>
    <p class="text-sm text-[var(--muted)]">
      Markdown notes in ~/StudioVault/library indexed via SQLite FTS5 and qmd.
    </p>
  </header>

  <section class="space-y-4">
    <form onsubmit={(e) => void handleSearch(e)} class="flex gap-2">
      <div class="relative flex-1">
        <Search class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
        <input
          type="search"
          bind:value={query}
          placeholder="Search vault notes..."
          aria-label="Search vault notes"
          class="w-full rounded-sm border hairline py-2 pl-9 pr-3 text-xs focus:outline-none"
          style="background: var(--surface); color: var(--ink);"
        />
      </div>
      <Button type="submit" variant="primary" disabled={searching}>
        {searching ? "Searching..." : "Search"}
      </Button>
      {#if query}
        <Button variant="ghost" onclick={clearSearch} aria-label="Clear search">
          <X class="h-3.5 w-3.5" />
        </Button>
      {/if}
    </form>

    {#if statusNote}
      <p class="text-xs text-[var(--muted)]">{statusNote}</p>
    {:else if searchedQuery}
      <p class="text-xs text-[var(--muted)]">
        <span class="font-code text-[var(--ink)]"><NumberFlow value={hits.length} /></span>
        {hits.length === 1 ? "result" : "results"} for "{searchedQuery}"
      </p>
    {/if}

    {#if hits.length > 0}
      <ul class="divide-y hairline border-t border-b hairline">
        {#each hits as hit (hit.id)}
          <li class="space-y-1.5 py-4">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <h2 class="font-editorial text-lg font-normal">{hit.title || hit.path}</h2>
              <div class="flex items-center gap-2">
                <Badge variant="muted">{hit.kind}</Badge>
                <span class="font-code text-[11px] text-[var(--muted)]">{hit.path}</span>
              </div>
            </div>
            {#if hit.snippet}
              <p class="text-sm leading-relaxed text-[var(--muted)]">{hit.snippet}</p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="space-y-3 border-t hairline pt-6">
    <h2 class="text-sm font-medium text-[var(--ink)]">Archive principles</h2>
    <ul class="divide-y hairline border-t border-b hairline text-sm text-[var(--muted)]">
      <li class="py-3">Preserve original URLs and track dead links in plain Markdown.</li>
      <li class="py-3">Read-only bridge to Kept for saved social posts.</li>
      <li class="py-3">Zero bulk video downloads or opaque binary databases.</li>
    </ul>
  </section>
</div>
