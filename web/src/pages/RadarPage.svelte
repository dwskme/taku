<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { ArrowRight, ArrowUpRight, RefreshCw } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import {
    type RadarRepo,
    fetchProjects,
    repoDisplayName,
    repoLatestCommit,
    scanRadar,
  } from "../lib/api";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";

  const STARTER_REPOS: RadarRepo[] = [
    {
      slug: "kiroku",
      name: "Kiroku",
      tech: ["TypeScript", "SQLite", "MCP"],
      latest_commit: "local-first media tracker",
      summary: "Local-first media tracker with MCP bridge",
    },
    {
      slug: "kept",
      name: "Kept",
      tech: ["Python", "Ollama", "MLX"],
      latest_commit: "offline archive",
      summary: "Offline Ollama and MLX Whisper archive",
    },
    {
      slug: "lumenfilm",
      name: "LumenFilm",
      tech: ["Swift", "Metal"],
      latest_commit: "color science pipeline",
      summary: "Physically based film looks",
    },
    {
      slug: "taku",
      name: "Taku",
      tech: ["Svelte 5", "Blood", "SQLite"],
      latest_tag: "v0.7.0-beta",
      latest_commit: "Hallmark editorial overhaul",
      summary: "Local-first personal studio engine",
    },
  ];

  let repos = $state<RadarRepo[]>(STARTER_REPOS);
  let scanning = $state(false);
  let statusLine = $state("Starter list loaded. Run a scan to index configured dev roots.");

  $effect(() => {
    let active = true;
    void fetchProjects().then((res) => {
      if (!active) return;
      if (res.ok && res.data.length > 0) {
        repos = res.data.map((p) => ({
          slug: p.slug,
          name: p.title || p.slug,
          summary: p.summary,
          tech: p.tech ?? [],
          latest_tag: p.latest_tag,
          latest_commit: p.updated ? `updated ${p.updated}` : "",
          repo_path: p.repo_path,
        }));
        statusLine = "Loaded indexed project cards from StudioVault.";
      } else if (!res.ok && res.offline) {
        statusLine = "Backend offline. Showing starter repositories.";
      }
    });
    return () => {
      active = false;
    };
  });

  async function handleScan() {
    if (scanning) return;
    scanning = true;
    statusLine = "Scanning configured dev roots...";
    const res = await scanRadar();
    scanning = false;

    if (res.ok) {
      if (res.data.repos.length > 0) {
        repos = res.data.repos;
        statusLine = `Scanned ${res.data.scanned} repositories and updated StudioVault.`;
        toast.success(`Scanned ${res.data.scanned} repositories`);
      } else {
        repos = STARTER_REPOS;
        statusLine = "Zero repositories found in dev roots. Showing starter list.";
        toast.info("No repositories found in dev roots");
      }
      return;
    }

    if (res.offline) {
      statusLine = "Backend offline. Start taku-backend on 127.0.0.1:4177 to scan.";
      toast.info("Backend offline");
      return;
    }

    statusLine = `Scan failed (${res.status}): ${res.error}`;
    toast.error(`Scan failed (${res.status})`);
  }
</script>

<div class="space-y-8">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b hairline pb-6">
    <div class="space-y-2">
      <div class="flex items-center gap-3 text-xs text-[var(--muted)]">
        <span>Project Radar</span>
        <span class="font-code">
          <NumberFlow value={repos.length} /> repositories
        </span>
      </div>
      <h1 class="font-editorial text-3xl font-normal">Shallow repository overview.</h1>
      <p class="text-sm text-[var(--muted)]">
        Reads README heads, manifests, recent commits, and tags without bulk-reading source trees.
      </p>
    </div>

    <Button variant="primary" disabled={scanning} onclick={() => void handleScan()}>
      <RefreshCw class={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
      <span>{scanning ? "Scanning..." : "Scan Repositories"}</span>
    </Button>
  </header>

  <p class="text-xs text-[var(--muted)]">{statusLine}</p>

  <div class="divide-y hairline border-t border-b hairline">
    {#each repos as repo (repo.slug)}
      <div class="flex flex-col gap-3 py-5 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0 space-y-2">
          <div class="flex flex-wrap items-baseline gap-2.5">
            <h2 class="font-editorial text-xl font-normal">{repoDisplayName(repo)}</h2>
            {#each repo.tech as tag (tag)}
              <Badge variant="muted">{tag}</Badge>
            {/each}
          </div>

          {#if repo.latest_tag || repoLatestCommit(repo)}
            <div class="flex flex-wrap items-center gap-3 font-code text-xs text-[var(--muted)]">
              {#if repo.latest_tag}
                <span class="text-[var(--accent)]">{repo.latest_tag}</span>
              {/if}
              {#if repoLatestCommit(repo)}
                <span>{repoLatestCommit(repo)}</span>
              {/if}
            </div>
          {/if}

          {#if repo.summary}
            <p class="text-sm leading-relaxed text-[var(--muted)]">{repo.summary}</p>
          {/if}
        </div>

        <div class="flex shrink-0 items-center gap-2 self-start">
          <a
            href={obsidianUrl(`projects/${repo.slug}.md`)}
            class="inline-flex items-center gap-1 rounded-sm border hairline px-2.5 py-1.5 text-xs text-[var(--muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--ink)]"
          >
            <span>Obsidian</span>
            <ArrowUpRight class="h-3.5 w-3.5" />
          </a>
          <Button size="sm" onclick={() => app.openStudioWithRepo(repo)}>
            <span>Draft Post</span>
            <ArrowRight class="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    {/each}
  </div>
</div>
