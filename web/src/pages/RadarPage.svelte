<script lang="ts">
  import SvelteMarkdown from "@humanspeak/svelte-markdown";
  import NumberFlow from "@number-flow/svelte";
  import { Dialog, Popover } from "bits-ui";
  import {
    Archive,
    ArrowUpDown,
    CheckCircle2,
    Copy,
    ExternalLink,
    FolderOpen,
    GitBranch,
    LayoutGrid,
    List,
    Loader2,
    MoreHorizontal,
    Newspaper,
    PenLine,
    Pin,
    Plus,
    RefreshCw,
    Save,
    Search,
    Star,
    Trash2,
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
    type ProjectRecord,
    type RadarCandidate,
    type RadarRepo,
    type WeeklyDigestResponse,
    closeGitHubIssue,
    createGitHubIssue,
    createProject,
    deleteProject,
    discoverRadarCandidates,
    fetchGitHubIssues,
    fetchGitHubRepo,
    fetchIgnoredRadar,
    fetchProjects,
    fetchWeeklyDigest,
    ignoreRadarRepos,
    importGitProject,
    importSelectedRadar,
    unignoreRadarRepo,
    patchGitHubRepo,
    repoDisplayName,
    repoLatestCommit,
    scanRadar,
    slugifyTitle,
    updateProject,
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
      latest_tag: "v0.10.0-beta",
      latest_commit: "Swiss Editorial Atelier redesign",
      summary: "Local-first personal studio engine",
    },
  ];

  let repos = $state<RadarRepo[]>([]);
  let loadingRepos = $state(true);
  let filterQuery = $state("");
  let viewMode = $state<"list" | "table">("list");
  let sortKey = $state<"name" | "tag" | "stack">("name");
  let sortAsc = $state(true);
  let folderFilter = $state<"all" | "pinned" | "active" | "archived">("all");
  let radarOrder = $state<string[]>(readRadarOrder());
  let draggingSlug = $state<string | null>(null);
  let scanning = $state(false);
  let statusLine = $state("Loading project cards...");

  function readRadarOrder(): string[] {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("taku-radar-order");
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  }

  function saveRadarOrder(next: string[]) {
    radarOrder = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("taku-radar-order", JSON.stringify(next));
      } catch {}
    }
  }

  function reorderRepo(fromSlug: string, toSlug: string) {
    if (!fromSlug || !toSlug || fromSlug === toSlug) return;
    const base = filteredRepos.map((r) => r.slug);
    const fromIdx = base.indexOf(fromSlug);
    const toIdx = base.indexOf(toSlug);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = base.splice(fromIdx, 1);
    base.splice(toIdx, 0, moved);
    saveRadarOrder(base);
  }

  // Weekly Ship Digest drawer
  let digestOpen = $state(false);
  let digestLoading = $state(false);
  let digestDays = $state<7 | 14 | 30>(7);
  let digestShowAll = $state(false);
  let digest = $state<WeeklyDigestResponse | null>(null);

  async function openWeeklyDigest(opts?: { days?: 7 | 14 | 30; showAll?: boolean }) {
    if (opts?.days) digestDays = opts.days;
    if (opts?.showAll !== undefined) digestShowAll = opts.showAll;
    digestOpen = true;
    digestLoading = true;
    const res = await fetchWeeklyDigest({
      days: digestDays,
      show_all: digestShowAll,
    });
    digestLoading = false;
    if (res.ok) {
      digest = res.data;
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  function toggleSort(key: "name" | "tag" | "stack") {
    if (sortKey === key) {
      sortAsc = !sortAsc;
    } else {
      sortKey = key;
      sortAsc = true;
    }
  }

  // Add Custom Project drawer (git or non-git)
  let addOpen = $state(false);
  let newProjTitle = $state("");
  let newProjSummary = $state("");
  let newProjTech = $state("");
  let newProjPath = $state("");
  let newProjGitUrl = $state("");
  let creatingProj = $state(false);
  let visibleLimit = $state(25);
  let pickerOpen = $state(false);
  let discovering = $state(false);
  let discoverError = $state<string | null>(null);
  let importingSelected = $state(false);
  let candidates = $state<RadarCandidate[]>([]);
  let ignoredSlugs = $state<string[]>([]);
  let pickerQuery = $state("");
  let selectedImportSlugs = $state<string[]>([]);
  let openMenuSlug = $state<string | null>(null);

  const filteredCandidates = $derived.by(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (c) =>
        c.repo.slug.toLowerCase().includes(q) ||
        (c.repo.name || "").toLowerCase().includes(q) ||
        (c.repo.repo_path || "").toLowerCase().includes(q),
    );
  });

  $effect(() => {
    void fetchIgnoredRadar().then((res) => {
      if (res.ok) ignoredSlugs = res.data.ignored;
    });
  });

  async function openImportPicker() {
    discovering = true;
    discoverError = null;
    pickerOpen = true;
    const res = await discoverRadarCandidates();
    discovering = false;
    if (res.ok) {
      candidates = res.data.candidates;
      ignoredSlugs = res.data.ignored;
      selectedImportSlugs = candidates
        .filter((c) => !c.already_imported && !c.duplicate_of && !c.ignored)
        .map((c) => c.repo.slug);
    } else if (res.offline) {
      candidates = [];
      discoverError = "Backend offline. Start taku-backend to discover repositories.";
      toast.info("Backend offline");
    } else {
      candidates = [];
      discoverError = `Discover failed (${res.status}): ${res.error}`;
      toast.error(`Discover failed (${res.status})`);
    }
  }

  function toggleImportSlug(slug: string) {
    selectedImportSlugs = selectedImportSlugs.includes(slug)
      ? selectedImportSlugs.filter((s) => s !== slug)
      : [...selectedImportSlugs, slug];
  }

  async function toggleIgnoreCandidate(cand: RadarCandidate) {
    const slug = cand.repo.slug;
    const res = cand.ignored ? await unignoreRadarRepo(slug) : await ignoreRadarRepos([slug]);
    if (res.ok) {
      ignoredSlugs = res.data.ignored;
      candidates = candidates.map((c) =>
        c.repo.slug === slug ? { ...c, ignored: !cand.ignored } : c,
      );
      if (!cand.ignored) {
        selectedImportSlugs = selectedImportSlugs.filter((s) => s !== slug);
      }
      toast.success(cand.ignored ? `Unignored ${slug}` : `Ignored ${slug}`);
    }
  }

  async function handleImportSelected() {
    importingSelected = true;
    const res = await importSelectedRadar({ slugs: selectedImportSlugs });
    importingSelected = false;
    if (res.ok) {
      ignoredSlugs = res.data.ignored;
      pickerOpen = false;
      toast.success(`Imported ${res.data.imported} project(s)`);
      const next = await fetchProjects();
      if (next.ok) {
        repos = next.data.filter((p) => p.slug !== "_template").map(mapProjectToRepo);
        statusLine =
          repos.length > 0
            ? "Loaded indexed project cards from StudioVault."
            : "No indexed projects yet. Run a scan or add a project.";
      }
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Import failed (${res.status})`);
    }
  }

  async function removeAllDuplicates() {
    const extras = duplicateGroups.flatMap((g) => g.list.slice(1));
    for (const dup of extras) {
      await handleDeleteProject(dup);
    }
  }

  const duplicateGroups = $derived.by(() => {
    const byKey = new Map<string, RadarRepo[]>();
    for (const r of repos) {
      const key = (r.repo_path?.trim() || repoDisplayName(r)).toLowerCase();
      if (!key) continue;
      const list = byKey.get(key) ?? [];
      list.push(r);
      byKey.set(key, list);
    }
    return [...byKey.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([key, list]) => ({ key, list }));
  });

  async function handleCreateProject(e: SubmitEvent) {
    e.preventDefault();
    const gitUrl = newProjGitUrl.trim();
    if ((!newProjTitle.trim() && !gitUrl) || creatingProj) return;
    creatingProj = true;

    const res = gitUrl
      ? await importGitProject({
          git_url: gitUrl,
          title: newProjTitle.trim() || undefined,
          summary: newProjSummary.trim() || undefined,
        })
      : await createProject({
          slug: slugifyTitle(newProjTitle),
          title: newProjTitle.trim(),
          summary: newProjSummary.trim(),
          repo_path: newProjPath.trim() || undefined,
          tech: newProjTech
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          status: "active",
        });
    creatingProj = false;

    if (res.ok) {
      repos = [
        {
          slug: res.data.slug,
          name: res.data.title,
          summary: res.data.summary,
          tech: res.data.tech ?? [],
          repo_path: res.data.repo_path,
          pinned: Boolean(res.data.pinned),
          status: res.data.status || "active",
        },
        ...repos.filter((r) => r.slug !== res.data.slug),
      ];
      newProjTitle = "";
      newProjSummary = "";
      newProjTech = "";
      newProjPath = "";
      newProjGitUrl = "";
      addOpen = false;
      statusLine = "Loaded indexed project cards from StudioVault.";
      toast.success(gitUrl ? `Imported ${res.data.title} from Git URL` : `Added project ${res.data.title}`);
      return;
    }
    if (res.offline) toast.info("Backend offline");
    else toast.error(`Create failed (${res.status})`);
  }

  async function handleArchiveProject(repo: RadarRepo) {
    const nextStatus = repo.status === "archived" ? "active" : "archived";
    const res = await updateProject(repo.slug, {
      title: repoDisplayName(repo),
      summary: repo.summary,
      status: nextStatus,
    });
    if (res.ok) {
      repos = repos.map((r) => (r.slug === repo.slug ? { ...r, status: nextStatus } : r));
      toast.success(
        nextStatus === "archived"
          ? `Archived ${repoDisplayName(repo)}`
          : `Restored ${repoDisplayName(repo)}`,
      );
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  async function handlePinProject(repo: RadarRepo) {
    const nextPinned = !repo.pinned;
    repos = repos.map((r) => (r.slug === repo.slug ? { ...r, pinned: nextPinned } : r));
    const res = await updateProject(repo.slug, {
      title: repoDisplayName(repo),
      summary: repo.summary,
      pinned: nextPinned,
    });
    if (res.ok) {
      toast.success(nextPinned ? `Pinned ${repoDisplayName(repo)}` : `Unpinned ${repoDisplayName(repo)}`);
    } else if (res.offline) {
      toast.info("Updated locally (backend offline)");
    }
  }

  async function handleDeleteProject(repo: RadarRepo) {
    repos = repos.filter((r) => r.slug !== repo.slug);
    const res = await deleteProject(repo.slug);
    if (res.ok) toast.success(`Removed ${repoDisplayName(repo)}`);
    else if (res.offline) toast.info("Removed locally (backend offline)");
  }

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
    const list = repos.filter((r) => {
      if (folderFilter === "pinned" && !r.pinned) return false;
      if (folderFilter === "active" && r.status === "archived") return false;
      if (folderFilter === "archived" && r.status !== "archived") return false;
      if (!q) return true;
      const name = repoDisplayName(r).toLowerCase();
      const summary = (r.summary ?? "").toLowerCase();
      const stack = r.tech.join(" ").toLowerCase();
      return name.includes(q) || summary.includes(q) || stack.includes(q);
    });
    list.sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      const ai = radarOrder.indexOf(a.slug);
      const bi = radarOrder.indexOf(b.slug);
      if (ai >= 0 || bi >= 0) {
        const orderDiff = (ai < 0 ? 9999 : ai) - (bi < 0 ? 9999 : bi);
        if (orderDiff !== 0) return orderDiff;
      }
      const av =
        sortKey === "name"
          ? repoDisplayName(a).toLowerCase()
          : sortKey === "tag"
            ? (a.latest_tag ?? "").toLowerCase()
            : a.tech.join(",").toLowerCase();
      const bv =
        sortKey === "name"
          ? repoDisplayName(b).toLowerCase()
          : sortKey === "tag"
            ? (b.latest_tag ?? "").toLowerCase()
            : b.tech.join(",").toLowerCase();
      return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
    });
    return list;
  });

  const visibleRepos = $derived(filteredRepos.slice(0, visibleLimit));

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

  function mapProjectToRepo(p: ProjectRecord): RadarRepo {
    return {
      slug: p.slug,
      name: p.title || p.slug,
      summary: p.summary,
      tech: p.tech ?? [],
      latest_tag: p.latest_tag,
      latest_commit: p.updated ? `updated ${p.updated}` : "",
      repo_path: p.repo_path,
      pinned: Boolean(p.pinned),
      status: p.status || "active",
    };
  }

  $effect(() => {
    let active = true;
    void fetchProjects().then((res) => {
      if (!active) return;
      loadingRepos = false;
      if (res.ok && res.data.length > 0) {
        repos = res.data.filter((p) => p.slug !== "_template").map(mapProjectToRepo);
        statusLine = "Loaded indexed project cards from StudioVault.";
      } else if (!res.ok && res.offline) {
        repos = STARTER_REPOS;
        statusLine = "Backend offline. Showing starter repositories.";
      } else {
        repos = [];
        statusLine = "No indexed projects yet. Run a scan or add a project.";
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
    if (!res.ok) {
      scanning = false;
      if (res.offline) {
        statusLine = "Backend offline. Start taku-backend on 127.0.0.1:4177 to scan.";
        toast.info("Backend offline");
        return;
      }
      statusLine = `Scan failed (${res.status}): ${res.error}`;
      toast.error(`Scan failed (${res.status})`);
      return;
    }

    const next = await fetchProjects();
    scanning = false;

    if (next.ok) {
      repos = next.data.filter((p) => p.slug !== "_template").map(mapProjectToRepo);
      if (res.data.scanned > 0) {
        statusLine = `Scanned ${res.data.scanned} repositories and updated StudioVault.`;
        toast.success(`Scanned ${res.data.scanned} repositories`);
      } else if (repos.length > 0) {
        statusLine = "No repositories found in dev roots. Showing indexed vault projects.";
        toast.info("No repositories found in dev roots");
      } else {
        statusLine = "No repositories found in dev roots. Add a project or update dev roots in Settings.";
        toast.info("No repositories found in dev roots");
      }
      return;
    }

    if (next.offline) {
      repos = STARTER_REPOS;
      statusLine = "Backend offline. Showing starter repositories.";
      toast.info("Backend offline");
      return;
    }

    statusLine = `Scan completed, but failed to reload projects (${next.status}): ${next.error}`;
    toast.error(`Reload failed (${next.status})`);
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
        <h1 class="font-editorial text-[28px] font-medium leading-[1.16] tracking-[-0.02em] text-ink">
          Project Radar
        </h1>
        <span class="font-code text-xs text-muted tabular-nums">
          {filteredRepos.length} {filteredRepos.length === 1 ? "repository" : "repositories"}
        </span>
      </div>
      <p class="text-sm text-muted">
        Reads README heads, manifests, recent commits, and tags — or add any non-git project.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <Button variant="ghost" onclick={() => void openWeeklyDigest()}>
        <Newspaper class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
        <span>Weekly Digest</span>
      </Button>
      <Button variant="default" onclick={() => (addOpen = true)}>
        <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>Add Project</span>
      </Button>
      <Button variant="default" onclick={() => void openImportPicker()}>
        <FolderOpen class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>Discover &amp; Import</span>
      </Button>
      <Button variant="accent" loading={scanning} onclick={() => void handleScan()}>
        {#if scanning}
          <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {:else}
          <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.85} />
        {/if}
        <span>{scanning ? "Scanning..." : "Scan Repositories"}</span>
      </Button>
    </div>
  </header>

  <div class="flex flex-wrap items-center justify-between gap-4">
    <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <div class="relative w-full sm:w-64">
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
      <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
        {#each ["all", "pinned", "active", "archived"] as const as folder (folder)}
          <button
            type="button"
            onclick={() => (folderFilter = folder)}
            class={folderFilter === folder
              ? "cursor-pointer rounded-[4px] bg-surface px-2 py-1 text-xs font-medium capitalize text-ink shadow-[var(--shadow-control)]"
              : "cursor-pointer rounded-[4px] px-2 py-1 text-xs capitalize text-muted hover:text-ink"}
          >
            {folder}
          </button>
        {/each}
      </div>
      <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
        <button
          type="button"
          onclick={() => (viewMode = "list")}
          aria-label="Cards view"
          class={viewMode === "list"
            ? "inline-flex cursor-pointer items-center gap-1 rounded-[4px] bg-surface px-2 py-1 text-xs font-medium text-ink shadow-[var(--shadow-control)]"
            : "inline-flex cursor-pointer items-center gap-1 rounded-[4px] px-2 py-1 text-xs text-muted hover:text-ink"}
        >
          <LayoutGrid class="h-3.5 w-3.5" />
          <span>Cards</span>
        </button>
        <button
          type="button"
          onclick={() => (viewMode = "table")}
          aria-label="Table view"
          class={viewMode === "table"
            ? "inline-flex cursor-pointer items-center gap-1 rounded-[4px] bg-surface px-2 py-1 text-xs font-medium text-ink shadow-[var(--shadow-control)]"
            : "inline-flex cursor-pointer items-center gap-1 rounded-[4px] px-2 py-1 text-xs text-muted hover:text-ink"}
        >
          <List class="h-3.5 w-3.5" />
          <span>Table</span>
        </button>
      </div>
    </div>
    <div class="flex items-center gap-2">
      {#if ignoredSlugs.length > 0}
        <button
          type="button"
          onclick={() => void openImportPicker()}
          class="cursor-pointer rounded-[6px] border border-rule bg-surface px-2.5 py-1 font-code text-[11px] text-muted hover:border-rule-strong hover:text-ink"
        >
          Ignored ({ignoredSlugs.length})
        </button>
      {/if}
      <p class="text-xs text-muted">{statusLine}</p>
    </div>
  </div>

  {#if duplicateGroups.length > 0}
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-warn/40 bg-warn-soft px-4 py-2.5 text-xs text-warn">
      <span>
        Found {duplicateGroups.length} potential duplicate {duplicateGroups.length === 1 ? "project" : "projects"}
        ({duplicateGroups.map((g) => g.list.map((r) => r.slug).join(" / ")).join(", ")}).
      </span>
      <div class="flex items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          onclick={() => {
            const dup = duplicateGroups[0]?.list[1];
            if (dup) void handleDeleteProject(dup);
          }}
        >
          Remove ({duplicateGroups[0]?.list[1]?.slug})
        </Button>
        {#if duplicateGroups.length > 1 || (duplicateGroups[0]?.list.length ?? 0) > 2}
          <Button variant="danger" size="sm" onclick={() => void removeAllDuplicates()}>
            Remove All Duplicates
          </Button>
        {/if}
      </div>
    </div>
  {/if}

  {#if loadingRepos}
    <div class="divide-y divide-rule border-t border-b border-rule" aria-busy="true">
      {#each [1, 2, 3] as n (n)}
        <div class="flex animate-pulse items-center justify-between gap-4 py-5">
          <div class="space-y-2">
            <div class="h-5 w-44 rounded bg-raised"></div>
            <div class="h-3.5 w-72 rounded bg-raised/70"></div>
          </div>
          <div class="h-7 w-24 rounded bg-raised"></div>
        </div>
      {/each}
    </div>
  {:else if repos.length === 0}
    <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-6">
      <p class="text-sm text-muted">
        No indexed projects yet. Run a scan or add a project.
      </p>
      <div class="flex items-center gap-2">
        <Button variant="default" size="sm" onclick={() => (addOpen = true)}>
          <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Add Project</span>
        </Button>
        <Button variant="accent" size="sm" loading={scanning} onclick={() => void handleScan()}>
          <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Scan Repositories</span>
        </Button>
      </div>
    </div>
  {:else if filteredRepos.length === 0}
    <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-6">
      {#if filterQuery.trim()}
        <p class="text-sm text-muted">
          No repositories match "{filterQuery.trim()}".
        </p>
        <Button variant="ghost" size="sm" onclick={() => (filterQuery = "")}>
          <span>Clear filter</span>
        </Button>
      {:else}
        <p class="text-sm text-muted">
          No {folderFilter} projects yet.
        </p>
        <Button variant="ghost" size="sm" onclick={() => (folderFilter = "all")}>
          <span>Show all</span>
        </Button>
      {/if}
    </div>
  {:else if viewMode === "table"}
    <div class="overflow-x-auto border-t border-b border-rule">
      <table class="w-full border-collapse text-left text-xs">
        <thead>
          <tr class="border-b border-rule text-muted">
            <th class="py-2.5 pr-4 font-medium">
              <button
                type="button"
                onclick={() => toggleSort("name")}
                class="inline-flex cursor-pointer items-center gap-1 hover:text-ink"
              >
                <span>Project</span>
                <ArrowUpDown class="h-3 w-3" />
              </button>
            </th>
            <th class="py-2.5 pr-4 font-medium">
              <button
                type="button"
                onclick={() => toggleSort("stack")}
                class="inline-flex cursor-pointer items-center gap-1 hover:text-ink"
              >
                <span>Stack</span>
                <ArrowUpDown class="h-3 w-3" />
              </button>
            </th>
            <th class="py-2.5 pr-4 font-medium">
              <button
                type="button"
                onclick={() => toggleSort("tag")}
                class="inline-flex cursor-pointer items-center gap-1 hover:text-ink"
              >
                <span>Release</span>
                <ArrowUpDown class="h-3 w-3" />
              </button>
            </th>
            <th class="py-2.5 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-rule">
          {#each filteredRepos as repo (repo.slug)}
            <tr class="transition-colors duration-100 hover:bg-surface/70">
              <td class="py-3 pr-4">
                <button
                  type="button"
                  onclick={() => app.navigate(`/projects/${repo.slug}`)}
                  class="cursor-pointer font-editorial text-base font-medium text-ink hover:text-accent-ink"
                >
                  {repoDisplayName(repo)}
                </button>
              </td>
              <td class="py-3 pr-4">
                <div class="flex flex-wrap gap-1">
                  {#each repo.tech.slice(0, 3) as tag (tag)}
                    <Badge variant="muted">{tag}</Badge>
                  {/each}
                </div>
              </td>
              <td class="py-3 pr-4 font-code text-accent-ink">{repo.latest_tag || "—"}</td>
              <td class="py-3 text-right">
                <div class="inline-flex items-center gap-1.5">
                  <Button variant="ghost" size="sm" onclick={() => app.navigate(`/projects/${repo.slug}`)}>
                    Workspace
                  </Button>
                  <Button variant="ghost" size="sm" onclick={() => void openGitHubInspector(repo)}>
                    GitHub
                  </Button>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <div class="max-h-[68vh] divide-y divide-rule overflow-y-auto border-t border-b border-rule">
      {#each visibleRepos as repo (repo.slug)}
        <div
          role="listitem"
          draggable="true"
          ondragstart={() => (draggingSlug = repo.slug)}
          ondragover={(e) => e.preventDefault()}
          ondrop={() => {
            if (draggingSlug) reorderRepo(draggingSlug, repo.slug);
            draggingSlug = null;
          }}
          class="grid gap-4 px-2 py-4 transition-colors duration-100 hover:bg-surface/70 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
        >
          <div class="min-w-0 space-y-1.5">
            <div class="flex flex-wrap items-baseline gap-2.5">
              <button
                type="button"
                onclick={() => app.navigate(`/projects/${repo.slug}`)}
                class="cursor-pointer break-words text-left font-editorial text-xl font-medium leading-[1.28] tracking-[-0.01em] text-ink hover:text-accent-ink"
              >
                {repoDisplayName(repo)}
              </button>
              {#if repo.pinned}
                <Badge variant="accent">pinned</Badge>
              {/if}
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

          <div class="flex flex-wrap items-center gap-1.5 lg:shrink-0">
            <Button
              variant="default"
              size="sm"
              onclick={() => app.navigate(`/projects/${repo.slug}`)}
            >
              <FolderOpen class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
              <span>Workspace</span>
            </Button>
            <Button variant="ghost" size="sm" onclick={() => void openGitHubInspector(repo)}>
              <GitBranch class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
              <span>GitHub</span>
            </Button>
            <Button variant="ghost" size="sm" onclick={() => app.openStudioWithRepo(repo)}>
              <PenLine class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
              <span>Draft</span>
            </Button>
            <Popover.Root
              open={openMenuSlug === repo.slug}
              onOpenChange={(open) => {
                openMenuSlug = open ? repo.slug : null;
              }}
            >
              <Popover.Trigger
                aria-label={`More actions for ${repoDisplayName(repo)}`}
                title="More actions"
                class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-rule bg-surface text-muted transition-colors duration-100 hover:border-rule-strong hover:bg-raised hover:text-ink"
              >
                <MoreHorizontal class="h-3.5 w-3.5" strokeWidth={1.85} />
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  sideOffset={6}
                  align="end"
                  class="taku-overlay-anim z-[60] w-40 rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay p-1 text-xs text-ink shadow-[var(--shadow-overlay)]"
                >
                  <button
                    type="button"
                    onclick={() => {
                      openMenuSlug = null;
                      void handlePinProject(repo);
                    }}
                    class="flex w-full cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left text-ink-2 hover:bg-raised hover:text-ink"
                  >
                    <Pin class="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>{repo.pinned ? "Unpin" : "Pin"}</span>
                  </button>
                  <button
                    type="button"
                    onclick={() => {
                      openMenuSlug = null;
                      void handleArchiveProject(repo);
                    }}
                    class="flex w-full cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left text-ink-2 hover:bg-raised hover:text-ink"
                  >
                    <Archive class="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>{repo.status === "archived" ? "Restore" : "Archive"}</span>
                  </button>
                  <button
                    type="button"
                    onclick={() => {
                      openMenuSlug = null;
                      void handleDeleteProject(repo);
                    }}
                    class="flex w-full cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left text-danger hover:bg-danger-soft"
                  >
                    <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>Remove</span>
                  </button>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </div>
        </div>
      {/each}
    </div>
    {#if filteredRepos.length > visibleLimit}
      <div class="flex justify-center pt-2">
        <Button variant="default" size="sm" onclick={() => (visibleLimit += 25)}>
          Show 25 more ({filteredRepos.length - visibleLimit} remaining)
        </Button>
      </div>
    {/if}
  {/if}
</div>

<Dialog.Root bind:open={digestOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[540px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <div class="flex items-center gap-2.5">
          <Newspaper class="h-4 w-4 text-accent" strokeWidth={1.85} />
          <Dialog.Title class="font-editorial text-xl font-medium tracking-[-0.01em] text-ink">
            Weekly Ship Digest
          </Dialog.Title>
        </div>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
          aria-label="Close weekly digest"
        >
          <X class="h-4 w-4" strokeWidth={1.85} />
        </Dialog.Close>
      </div>

      <div class="flex-1 space-y-5 overflow-y-auto px-6 py-5">
        {#if digestLoading}
          <div class="flex items-center gap-2 py-6 text-sm text-muted">
            <Loader2 class="h-4 w-4 animate-spin text-accent" />
            <span>Compiling weekly digest...</span>
          </div>
        {:else if !digest}
          <p class="text-sm text-muted">Start taku-backend to generate your weekly shipping digest.</p>
        {:else}
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-4">
            <div class="flex flex-wrap items-center gap-2">
              <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5 font-code text-[11px]">
                {#each [7, 14, 30] as const as d (d)}
                  <button
                    type="button"
                    onclick={() => void openWeeklyDigest({ days: d })}
                    class={digestDays === d
                      ? "cursor-pointer rounded-[4px] bg-surface px-2 py-0.5 font-medium text-ink shadow-[var(--shadow-control)]"
                      : "cursor-pointer rounded-[4px] px-2 py-0.5 text-muted hover:text-ink"}
                  >
                    {d}d
                  </button>
                {/each}
              </div>
              <span class="font-code text-xs text-muted tabular-nums">
                {digest.week_start} to {digest.week_end}
              </span>
            </div>
            <div class="flex items-center gap-2">
              {#if (digest.truncated_commits ?? 0) > 0 || digestShowAll}
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => void openWeeklyDigest({ showAll: !digestShowAll })}
                >
                  <span>{digestShowAll ? "Compact" : `Show all (${digest.recent_commits.length})`}</span>
                </Button>
              {/if}
              <Button
                variant="default"
                size="sm"
                onclick={async () => {
                  if (!digest) return;
                  await navigator.clipboard.writeText(digest.markdown);
                  toast.success("Copied weekly digest Markdown");
                }}
              >
                <Copy class="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Copy</span>
              </Button>
              <Button
                variant="accent"
                size="sm"
                onclick={() => {
                  if (!digest) return;
                  app.activeDraftId = undefined;
                  app.studioDraft = `---\ntitle: "What I Shipped (${digest.week_start})"\nplatform: "blog"\nstatus: "draft"\nproject: ""\n---\n\n${digest.markdown}`;
                  digestOpen = false;
                  app.navigate("/studio");
                }}
              >
                <PenLine class="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Open in Studio</span>
              </Button>
            </div>
          </div>

          <div class="taku-markdown space-y-3 text-sm leading-relaxed text-ink-2">
            <SvelteMarkdown source={digest.markdown} />
          </div>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>


<Dialog.Root bind:open={addOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <Dialog.Title class="font-editorial text-xl font-medium tracking-[-0.01em] text-ink">
          Add custom project
        </Dialog.Title>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
          aria-label="Close add project"
        >
          <X class="h-4 w-4" strokeWidth={1.85} />
        </Dialog.Close>
      </div>

      <form onsubmit={(e) => void handleCreateProject(e)} class="flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <Dialog.Description class="text-xs leading-relaxed text-muted">
          Track any project — local git repo, writing series, client engagement, or research track.
        </Dialog.Description>
        <div class="space-y-1.5">
          <label for="new-proj-git" class="text-xs font-medium text-ink-2">Import from Git URL (optional)</label>
          <Input id="new-proj-git" surface="sunken" bind:value={newProjGitUrl} placeholder="https://github.com/owner/repo" class="font-code text-xs" />
        </div>
        <div class="space-y-1.5">
          <label for="new-proj-title" class="text-xs font-medium text-ink-2">Project name</label>
          <Input id="new-proj-title" required={!newProjGitUrl.trim()} surface="sunken" bind:value={newProjTitle} placeholder="Q2 Architecture Book" />
        </div>
        <div class="space-y-1.5">
          <label for="new-proj-sum" class="text-xs font-medium text-ink-2">Summary</label>
          <Textarea id="new-proj-sum" rows={3} surface="sunken" bind:value={newProjSummary} placeholder="One-line goal or scope..." />
        </div>
        <div class="space-y-1.5">
          <label for="new-proj-tech" class="text-xs font-medium text-ink-2">Tags / Stack (comma-separated)</label>
          <Input id="new-proj-tech" surface="sunken" bind:value={newProjTech} placeholder="writing, rust, design" class="font-code text-xs" />
        </div>
        <div class="space-y-1.5">
          <label for="new-proj-path" class="text-xs font-medium text-ink-2">Local folder path (optional)</label>
          <Input id="new-proj-path" surface="sunken" bind:value={newProjPath} placeholder="~/Development/..." class="font-code text-xs" />
        </div>
        <Button type="submit" variant="accent" loading={creatingProj}>
          <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>{creatingProj ? "Adding..." : "Create Project"}</span>
        </Button>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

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

<Dialog.Root bind:open={pickerOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-overlay-anim fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[min(94vw,760px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-5 py-3.5">
        <div>
          <Dialog.Title class="font-editorial text-xl font-medium text-ink">
            Discover &amp; Import Projects
          </Dialog.Title>
          <p class="font-code text-[11px] text-muted">
            Pick what to import, ignore unwanted repos permanently, and skip duplicates.
          </p>
        </div>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
          aria-label="Close import picker"
        >
          <X class="h-4 w-4" strokeWidth={1.85} />
        </Dialog.Close>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-2.5 text-xs">
        <Input
          type="search"
          surface="sunken"
          bind:value={pickerQuery}
          placeholder="Filter discovered repos..."
          class="h-8 w-56 text-xs"
        />
        <div class="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onclick={() => {
              selectedImportSlugs = candidates
                .filter((c) => !c.already_imported && !c.duplicate_of && !c.ignored)
                .map((c) => c.repo.slug);
            }}
          >
            Select All New
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onclick={() => {
              selectedImportSlugs = [];
            }}
          >
            Clear
          </Button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto px-5 py-3">
        {#if discovering}
          <div class="flex items-center gap-2 py-8 text-xs text-muted">
            <Loader2 class="h-4 w-4 animate-spin text-accent" />
            <span>Scanning dev roots...</span>
          </div>
        {:else if discoverError}
          <div
            role="alert"
            class="my-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-danger/40 bg-danger-soft px-4 py-3 text-xs text-danger"
          >
            <span>{discoverError}</span>
            <Button variant="default" size="sm" onclick={() => void openImportPicker()}>
              <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Retry</span>
            </Button>
          </div>
        {:else if filteredCandidates.length === 0}
          <p class="py-8 text-center text-xs text-muted">
            {pickerQuery.trim()
              ? "No matching repositories found."
              : "No repositories discovered in configured dev roots."}
          </p>
        {:else}
          <ul class="divide-y divide-rule">
            {#each filteredCandidates as cand (cand.repo.slug)}
              <li class="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                <label class="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={selectedImportSlugs.includes(cand.repo.slug)}
                    disabled={cand.ignored}
                    onchange={() => toggleImportSlug(cand.repo.slug)}
                    class="mt-0.5 h-3.5 w-3.5 accent-accent"
                  />
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class={cand.ignored ? "font-medium text-muted line-through" : "font-medium text-ink"}>
                        {cand.repo.name || cand.repo.slug}
                      </span>
                      {#if cand.ignored}
                        <Badge variant="muted">ignored</Badge>
                      {:else if cand.already_imported}
                        <Badge variant="ok">imported</Badge>
                      {:else if cand.duplicate_of}
                        <Badge variant="warn">dup of {cand.duplicate_of}</Badge>
                      {:else}
                        <Badge variant="accent">new</Badge>
                      {/if}
                    </div>
                    <div class="truncate font-code text-[10px] text-muted">{cand.repo.repo_path || cand.repo.slug}</div>
                  </div>
                </label>
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => void toggleIgnoreCandidate(cand)}
                >
                  {cand.ignored ? "Unignore" : "Ignore"}
                </Button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <div class="flex items-center justify-between border-t border-rule px-5 py-3 text-xs">
        <span class="font-code text-muted tabular-nums">{selectedImportSlugs.length} selected</span>
        <div class="flex items-center gap-2">
          <Button variant="ghost" size="sm" onclick={() => (pickerOpen = false)}>Cancel</Button>
          <Button
            variant="accent"
            size="sm"
            loading={importingSelected}
            disabled={selectedImportSlugs.length === 0}
            onclick={() => void handleImportSelected()}
          >
            Import Selected ({selectedImportSlugs.length})
          </Button>
        </div>
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
