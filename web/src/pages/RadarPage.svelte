<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Dialog } from "bits-ui";
  import {
    CheckCircle2,
    ExternalLink,
    GitBranch,
    Loader2,
    PenLine,
    Plus,
    RefreshCw,
    Save,
    Search,
    Star,
    X,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import Textarea from "../components/ui/Textarea.svelte";
  import {
    type GitHubIssue,
    type GitHubRepoInfo,
    type RadarRepo,
    closeGitHubIssue,
    createGitHubIssue,
    fetchGitHubIssues,
    fetchGitHubRepo,
    fetchProjects,
    patchGitHubRepo,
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
      tech: ["Svelte 5", "Bun", "SQLite"],
      latest_tag: "v0.7.5-beta",
      latest_commit: "Swiss Editorial Atelier redesign",
      summary: "Local-first personal studio engine",
    },
  ];

  let repos = $state<RadarRepo[]>(STARTER_REPOS);
  let filterQuery = $state("");
  let scanning = $state(false);
  let statusLine = $state("Starter list loaded. Run a scan to index configured dev roots.");

  // GitHub Inspector slide-over state
  let ghOpen = $state(false);
  let ghTargetRepo = $state<RadarRepo | null>(null);
  let ghLoading = $state(false);
  let ghInfo = $state<GitHubRepoInfo | null>(null);
  let ghIssues = $state<GitHubIssue[]>([]);
  let ghSaving = $state(false);
  let ghDesc = $state("");
  let ghHomepage = $state("");
  let ghTopicsText = $state("");
  let initialTopics = $state<string[]>([]);

  let newIssueTitle = $state("");
  let newIssueBody = $state("");
  let creatingIssue = $state(false);
  let closingIssueNum = $state<number | null>(null);

  const filteredRepos = $derived.by(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter((r) => {
      const name = repoDisplayName(r).toLowerCase();
      const summary = (r.summary ?? "").toLowerCase();
      const stack = r.tech.join(" ").toLowerCase();
      return name.includes(q) || summary.includes(q) || stack.includes(q);
    });
  });

  function extractTopics(info: GitHubRepoInfo | null): string[] {
    if (!info) return [];
    if (Array.isArray(info.topics)) return info.topics;
    if (Array.isArray(info.repositoryTopics)) {
      return info.repositoryTopics
        .map((t) => (typeof t === "string" ? t : t.name))
        .filter(Boolean);
    }
    return [];
  }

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

  async function openGitHubInspector(repo: RadarRepo) {
    ghTargetRepo = repo;
    ghOpen = true;
    ghLoading = true;
    ghInfo = null;
    ghIssues = [];
    newIssueTitle = "";
    newIssueBody = "";

    const localPath = repo.repo_path || repo.path;
    const res = await fetchGitHubRepo(localPath ? { path: localPath } : { repo: repo.slug });
    ghLoading = false;

    if (!res.ok) {
      ghInfo = {
        available: false,
        reason: res.offline
          ? "Backend offline. Start taku-backend to inspect GitHub repositories."
          : res.error,
      };
      return;
    }

    ghInfo = res.data;
    if (res.data.available) {
      ghDesc = res.data.description ?? "";
      ghHomepage = res.data.homepageUrl ?? "";
      const topics = extractTopics(res.data);
      initialTopics = topics;
      ghTopicsText = topics.join(", ");

      const fullRepo = res.data.nameWithOwner || res.data.repo;
      if (fullRepo) {
        const issuesRes = await fetchGitHubIssues(fullRepo);
        if (issuesRes.ok) {
          ghIssues = Array.isArray(issuesRes.data)
            ? issuesRes.data
            : (issuesRes.data.issues ?? []);
        }
      }
    }
  }

  async function handleSaveGitHubMeta(e: SubmitEvent) {
    e.preventDefault();
    const fullRepo = ghInfo?.nameWithOwner || ghInfo?.repo;
    if (!fullRepo || ghSaving) return;

    const nextTopics = ghTopicsText
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const addTopics = nextTopics.filter((t) => !initialTopics.includes(t));
    const removeTopics = initialTopics.filter((t) => !nextTopics.includes(t));

    ghSaving = true;
    const res = await patchGitHubRepo({
      repo: fullRepo,
      description: ghDesc.trim(),
      homepage: ghHomepage.trim(),
      add_topics: addTopics.length > 0 ? addTopics : undefined,
      remove_topics: removeTopics.length > 0 ? removeTopics : undefined,
    });
    ghSaving = false;

    if (res.ok) {
      if (!res.data.ok) {
        toast.error(res.data.error || "GitHub update failed");
        return;
      }
      if (res.data.details) {
        ghInfo = res.data.details;
        initialTopics = extractTopics(res.data.details);
        ghTopicsText = initialTopics.join(", ");
      } else {
        initialTopics = nextTopics;
        ghTopicsText = nextTopics.join(", ");
      }
      toast.success(`Updated ${fullRepo}`);
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Update failed (${res.status}): ${res.error}`);
  }

  async function handleCreateIssue(e: SubmitEvent) {
    e.preventDefault();
    const fullRepo = ghInfo?.nameWithOwner || ghInfo?.repo;
    if (!fullRepo || !newIssueTitle.trim() || creatingIssue) return;

    creatingIssue = true;
    const res = await createGitHubIssue({
      repo: fullRepo,
      title: newIssueTitle.trim(),
      body: newIssueBody.trim() || undefined,
    });
    creatingIssue = false;

    if (res.ok) {
      if (!res.data.ok) {
        toast.error(res.data.error || "Issue creation failed");
        return;
      }
      toast.success(res.data.number ? `Created issue #${res.data.number}` : "Created GitHub issue");
      newIssueTitle = "";
      newIssueBody = "";
      const issuesRes = await fetchGitHubIssues(fullRepo);
      if (issuesRes.ok) {
        ghIssues = Array.isArray(issuesRes.data)
          ? issuesRes.data
          : (issuesRes.data.issues ?? []);
      }
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Issue creation failed (${res.status}): ${res.error}`);
  }

  async function handleCloseIssue(issueNumber: number) {
    const fullRepo = ghInfo?.nameWithOwner || ghInfo?.repo;
    if (!fullRepo || closingIssueNum !== null) return;
    closingIssueNum = issueNumber;
    const res = await closeGitHubIssue(fullRepo, issueNumber);
    closingIssueNum = null;

    if (res.ok) {
      ghIssues = ghIssues.filter((i) => i.number !== issueNumber);
      toast.success(`Closed issue #${issueNumber}`);
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Close failed (${res.status}): ${res.error}`);
  }
</script>

<div class="space-y-6">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-6">
    <div class="space-y-1.5">
      <div class="flex flex-wrap items-baseline gap-3">
        <h1 class="font-editorial text-[28px] font-normal leading-[1.18] tracking-[-0.015em] text-ink">
          Project Radar
        </h1>
        <span class="font-code text-xs text-muted tabular-nums">
          <NumberFlow value={filteredRepos.length} /> repositories
        </span>
      </div>
      <p class="text-sm text-muted">
        Reads README heads, manifests, recent commits, and tags without bulk-reading source trees.
      </p>
    </div>

    <Button variant="accent" loading={scanning} onclick={() => void handleScan()}>
      {#if scanning}
        <Loader2 class="h-3.5 w-3.5 animate-spin" />
      {:else}
        <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.75} />
      {/if}
      <span>{scanning ? "Scanning..." : "Scan Repositories"}</span>
    </Button>
  </header>

  <div class="flex flex-wrap items-center justify-between gap-4">
    <div class="relative w-full max-w-xs">
      <Search
        class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
        strokeWidth={1.75}
      />
      <Input
        type="search"
        surface="surface"
        bind:value={filterQuery}
        placeholder="Filter by name or stack..."
        aria-label="Filter repositories"
        class="h-8.5 pl-8.5 text-xs"
      />
    </div>
    <p class="text-xs text-muted">{statusLine}</p>
  </div>

  {#if filteredRepos.length === 0}
    <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-6">
      <p class="text-sm text-muted">
        No repositories match "{filterQuery}".
      </p>
      <Button variant="ghost" size="sm" onclick={() => (filterQuery = "")}>
        <span>Clear filter</span>
      </Button>
    </div>
  {:else}
    <div class="divide-y divide-rule border-t border-b border-rule">
      {#each filteredRepos as repo (repo.slug)}
        <div
          class="grid gap-4 px-2 py-4 transition-colors duration-100 hover:bg-surface/70 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
        >
          <div class="min-w-0 space-y-1.5">
            <div class="flex flex-wrap items-baseline gap-2.5">
              <h2 class="font-editorial text-xl font-normal leading-[1.28] tracking-[-0.01em] text-ink">
                {repoDisplayName(repo)}
              </h2>
              {#each repo.tech.slice(0, 4) as tag (tag)}
                <Badge variant="muted">{tag}</Badge>
              {/each}
            </div>

            {#if repo.summary}
              <p class="text-sm leading-relaxed text-ink-2">{repo.summary}</p>
            {/if}

            {#if repo.latest_tag || repoLatestCommit(repo)}
              <div class="flex flex-wrap items-center gap-3 font-code text-xs text-muted">
                {#if repo.latest_tag}
                  <span class="text-accent-ink">{repo.latest_tag}</span>
                {/if}
                {#if repoLatestCommit(repo)}
                  <span>{repoLatestCommit(repo)}</span>
                {/if}
              </div>
            {/if}
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <Button variant="ghost" size="sm" onclick={() => void openGitHubInspector(repo)}>
              <GitBranch class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>GitHub</span>
            </Button>
            <a
              href={obsidianUrl(`projects/${repo.slug}.md`)}
              class="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 text-xs font-medium text-muted transition-[background-color,color] duration-120 hover:bg-raised hover:text-ink"
            >
              <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Obsidian</span>
            </a>
            <Button variant="default" size="sm" onclick={() => app.openStudioWithRepo(repo)}>
              <PenLine class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Draft Post</span>
            </Button>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

<Dialog.Root bind:open={ghOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[520px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <div class="flex min-w-0 items-center gap-2.5">
          <GitBranch class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
          <Dialog.Title class="truncate font-editorial text-xl font-normal tracking-[-0.01em] text-ink">
            {ghInfo?.nameWithOwner || (ghTargetRepo ? repoDisplayName(ghTargetRepo) : "GitHub Inspector")}
          </Dialog.Title>
        </div>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-120 hover:bg-raised hover:text-ink"
          aria-label="Close GitHub inspector"
        >
          <X class="h-4 w-4" strokeWidth={1.75} />
        </Dialog.Close>
      </div>

      <div class="flex-1 space-y-6 overflow-y-auto px-6 py-5">
        {#if ghLoading}
          <div class="flex items-center gap-2.5 py-6 text-sm text-muted">
            <Loader2 class="h-4 w-4 animate-spin text-accent" />
            <span>Loading repository metadata from GitHub...</span>
          </div>
        {:else if !ghInfo?.available}
          <div class="border-t border-b border-rule py-5 text-sm text-muted">
            {ghInfo?.reason || "GitHub metadata unavailable for this repository."}
          </div>
        {:else}
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
            <div class="flex flex-wrap items-center gap-2">
              {#if ghInfo.visibility}
                <Badge variant="default">{ghInfo.visibility.toLowerCase()}</Badge>
              {/if}
              {#if typeof ghInfo.stargazerCount === "number"}
                <Badge variant="muted">
                  <Star class="mr-1 h-3 w-3" strokeWidth={1.75} />
                  {ghInfo.stargazerCount}
                </Badge>
              {/if}
              {#if typeof ghInfo.latestRelease === "string" ? ghInfo.latestRelease : ghInfo.latestRelease?.tagName}
                <Badge variant="accent">
                  {typeof ghInfo.latestRelease === "string"
                    ? ghInfo.latestRelease
                    : ghInfo.latestRelease?.tagName}
                </Badge>
              {/if}
            </div>
            {#if ghInfo.url}
              <a
                href={ghInfo.url}
                target="_blank"
                rel="noreferrer"
                class="inline-flex items-center gap-1.5 text-xs text-accent-ink hover:underline"
              >
                <ExternalLink class="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Open on GitHub</span>
              </a>
            {/if}
          </div>

          <form onsubmit={(e) => void handleSaveGitHubMeta(e)} class="space-y-4">
            <h3 class="text-xs font-medium text-ink">Repository metadata</h3>
            <div class="space-y-1.5">
              <label for="gh-desc" class="text-xs text-muted">Description</label>
              <Input id="gh-desc" surface="sunken" bind:value={ghDesc} />
            </div>
            <div class="space-y-1.5">
              <label for="gh-home" class="text-xs text-muted">Homepage URL</label>
              <Input
                id="gh-home"
                type="url"
                surface="sunken"
                bind:value={ghHomepage}
                placeholder="https://..."
                class="font-code text-xs"
              />
            </div>
            <div class="space-y-1.5">
              <label for="gh-topics" class="text-xs text-muted">Topics (comma-separated)</label>
              <Input
                id="gh-topics"
                surface="sunken"
                bind:value={ghTopicsText}
                placeholder="svelte, local-first, mcp"
                class="font-code text-xs"
              />
            </div>
            <Button type="submit" variant="accent" size="sm" loading={ghSaving}>
              {#if ghSaving}
                <Loader2 class="h-3.5 w-3.5 animate-spin" />
              {:else}
                <Save class="h-3.5 w-3.5" strokeWidth={1.75} />
              {/if}
              <span>{ghSaving ? "Saving..." : "Update GitHub Metadata"}</span>
            </Button>
          </form>

          <div class="space-y-4 border-t border-rule pt-5">
            <div class="flex items-baseline justify-between">
              <h3 class="text-xs font-medium text-ink">Open issues</h3>
              <span class="font-code text-[11px] text-muted tabular-nums">
                {ghIssues.length} open
              </span>
            </div>

            <form onsubmit={(e) => void handleCreateIssue(e)} class="space-y-2.5">
              <Input
                surface="sunken"
                bind:value={newIssueTitle}
                placeholder="New issue title..."
                aria-label="New GitHub issue title"
              />
              <Textarea
                rows={2}
                surface="sunken"
                bind:value={newIssueBody}
                placeholder="Optional details..."
                aria-label="New GitHub issue body"
              />
              <Button
                type="submit"
                variant="default"
                size="sm"
                loading={creatingIssue}
                disabled={!newIssueTitle.trim()}
              >
                {#if creatingIssue}
                  <Loader2 class="h-3.5 w-3.5 animate-spin" />
                {:else}
                  <Plus class="h-3.5 w-3.5" strokeWidth={1.75} />
                {/if}
                <span>Create Issue</span>
              </Button>
            </form>

            {#if ghIssues.length > 0}
              <ul class="divide-y divide-rule border-t border-b border-rule">
                {#each ghIssues as issue (issue.number)}
                  <li class="flex items-start justify-between gap-3 py-3">
                    <div class="min-w-0 space-y-1">
                      <div class="flex items-baseline gap-2">
                        <span class="font-code text-xs text-muted tabular-nums">
                          #{issue.number}
                        </span>
                        {#if issue.url}
                          <a
                            href={issue.url}
                            target="_blank"
                            rel="noreferrer"
                            class="text-xs font-medium text-ink hover:underline"
                          >
                            {issue.title}
                          </a>
                        {:else}
                          <span class="text-xs font-medium text-ink">{issue.title}</span>
                        {/if}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={closingIssueNum === issue.number}
                      onclick={() => void handleCloseIssue(issue.number)}
                    >
                      <CheckCircle2 class="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Close</span>
                    </Button>
                  </li>
                {/each}
              </ul>
            {:else}
              <p class="border-t border-b border-rule py-4 text-xs text-muted">
                No open issues on this repository.
              </p>
            {/if}
          </div>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
