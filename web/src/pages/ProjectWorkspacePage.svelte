<script lang="ts">
  import SvelteMarkdown from "@humanspeak/svelte-markdown";
  import { Tabs } from "bits-ui";
  import {
    AlertTriangle,
    Archive,
    ArrowLeft,
    ArrowRight,
    BookOpen,
    CheckCircle2,
    ExternalLink,
    FileDiff,
    GitBranch,
    Kanban,
    Link2,
    Loader2,
    PenLine,
    Pin,
    Plus,
    Sparkles,
    Trash2,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import {
    type ContentRecord,
    type GitHubIssue,
    type LaunchKitResult,
    type ProjectGitDiffResponse,
    type ProjectLink,
    type ProjectWorkspaceResponse,
    type TaskRecord,
    type TaskStatus,
    closeGitHubIssue,
    contentRecordToMarkdown,
    createGitHubIssue,
    createTask,
    deleteTask,
    fetchCampaignBundle,
    fetchGitHubIssues,
    fetchProjectGitDiff,
    fetchProjectWorktrees,
    fetchProjectWorkspace,
    generateAutoAdr,
    generateLaunchKit,
    queueGithubRelease,
    updateProject,
    updateTask,
  } from "../lib/api";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";

  interface Props {
    slug: string;
  }

  let { slug }: Props = $props();

  const COLUMNS: ReadonlyArray<{ id: TaskStatus; label: string }> = [
    { id: "backlog", label: "Backlog" },
    { id: "todo", label: "To Do" },
    { id: "in_progress", label: "In Progress" },
    { id: "done", label: "Done" },
  ];
  const STATUS_ORDER: readonly TaskStatus[] = ["backlog", "todo", "in_progress", "done"];

  let workspace = $state<ProjectWorkspaceResponse | null>(null);
  let loading = $state(true);
  let offline = $state(false);
  let activeTab = $state("overview");

  function cleanReadme(raw: string, repoUrl = ""): string {
    if (!raw) return "";
    const baseRepo = repoUrl ? repoUrl.replace(/\.git$/, "").replace(/\/$/, "") : "";
    return raw
      .replace(/<img\s+[^>]*src=["'](?!https?:\/\/)[^"']*["'][^>]*\/?>/gi, "")
      .replace(/<p[^>]*align=["']center["'][^>]*>\s*<\/p>/gi, "")
      .replace(/^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/gim, "> **$1:**")
      .replace(/\[([^\]]+)\]\((?!https?:\/\/|#|mailto:)([^)]+)\)/g, (_m, label: string, rel: string) => {
        const cleanRel = rel.replace(/^\.\//, "");
        return baseRepo ? `[${label}](${baseRepo}/blob/HEAD/${cleanRel})` : `\`${label}\``;
      })
      .trim();
  }

  function cleanSummary(raw: string): string {
    return raw
      .replace(/<[^>]+>/g, " ")
      .replace(/^>\s*/, "")
      .replace(/\*\*|__|`/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  let newLinkLabel = $state("");
  let newLinkUrl = $state("");
  let newTaskTitle = $state("");
  let ghIssues = $state<GitHubIssue[]>([]);
  let gitDiff = $state<ProjectGitDiffResponse | null>(null);
  let newIssueTitle = $state("");
  let creatingIssue = $state(false);
  let launchKit = $state<LaunchKitResult | null>(null);
  let runningWorkflow = $state<string | null>(null);
  let worktreeCount = $state(0);

  async function handleQueueRelease() {
    runningWorkflow = "release";
    const tag = workspace?.project.latest_tag?.trim() || "v0.1.0";
    const res = await queueGithubRelease({ project: slug, tag });
    runningWorkflow = null;
    if (res.ok) {
      toast.success(`Release ${tag} queued in Approvals`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Release queue failed (${res.status})`);
    }
  }

  async function handleLaunchKit() {
    runningWorkflow = "kit";
    const res = await generateLaunchKit({ project: slug });
    runningWorkflow = null;
    if (res.ok) {
      launchKit = res.data;
      toast.success("Launch kit generated");
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Launch kit failed (${res.status})`);
    }
  }

  async function handleAutoAdr() {
    runningWorkflow = "adr";
    const title = `Architecture note — ${workspace?.project.title || slug}`;
    const res = await generateAutoAdr({ project: slug, title, save: true });
    runningWorkflow = null;
    if (res.ok) {
      toast.success("ADR drafted and saved");
      await loadWorkspace();
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Auto-ADR failed (${res.status})`);
    }
  }

  async function handleCampaignBundle() {
    runningWorkflow = "bundle";
    const res = await fetchCampaignBundle(slug);
    runningWorkflow = null;
    if (res.ok) {
      const blob = new Blob([res.data.markdown], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.data.filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${res.data.filename}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Bundle export failed (${res.status})`);
    }
  }

  function openKitInStudio(platform: "linkedin" | "x" | "reddit", body: string) {
    const title = (workspace?.project.title || slug).replace(/"/g, '\\"');
    app.activeDraftId = undefined;
    app.studioDraft = `---\ntitle: "${title} Launch"\nplatform: "${platform}"\nstatus: "draft"\nproject: "${slug}"\n---\n\n${body}`;
    app.navigate("/studio");
  }

  async function loadWorkspace() {
    loading = true;
    const [res, diffRes, wtRes] = await Promise.all([
      fetchProjectWorkspace(slug),
      fetchProjectGitDiff(slug),
      fetchProjectWorktrees(slug),
    ]);
    loading = false;

    if (diffRes.ok) gitDiff = diffRes.data;
    if (wtRes.ok) worktreeCount = wtRes.data.worktrees.length;

    if (res.ok) {
      workspace = res.data;
      offline = false;
      const fullRepo = res.data.github?.nameWithOwner || res.data.github?.repo;
      if (res.data.github?.available && fullRepo) {
        const issuesRes = await fetchGitHubIssues(fullRepo);
        if (issuesRes.ok) {
          ghIssues = Array.isArray(issuesRes.data)
            ? issuesRes.data
            : (issuesRes.data.issues ?? []);
        }
      }
      return;
    }
    if (res.offline) {
      offline = true;
    }
  }

  $effect(() => {
    void slug;
    void loadWorkspace();
  });

  async function togglePin() {
    if (!workspace) return;
    const next = !workspace.project.pinned;
    const res = await updateProject(slug, { ...workspace.project, pinned: next });
    if (res.ok) {
      workspace = { ...workspace, project: res.data };
      toast.success(next ? "Pinned project" : "Unpinned project");
    }
  }

  async function toggleArchive() {
    if (!workspace) return;
    const nextStatus = workspace.project.status === "archived" ? "active" : "archived";
    const res = await updateProject(slug, { ...workspace.project, status: nextStatus });
    if (res.ok) {
      workspace = { ...workspace, project: res.data };
      toast.success(nextStatus === "archived" ? "Archived project" : "Restored project");
    }
  }

  async function handleAddLink(e: SubmitEvent) {
    e.preventDefault();
    if (!workspace || !newLinkLabel.trim() || !newLinkUrl.trim()) return;
    const nextLinks: ProjectLink[] = [
      ...(workspace.project.links ?? []),
      { label: newLinkLabel.trim(), url: newLinkUrl.trim(), kind: "link" },
    ];
    const res = await updateProject(slug, { ...workspace.project, links: nextLinks });
    if (res.ok) {
      workspace = { ...workspace, project: res.data };
      newLinkLabel = "";
      newLinkUrl = "";
      toast.success("Added project link");
    }
  }

  async function handleRemoveLink(idx: number) {
    if (!workspace) return;
    const nextLinks = (workspace.project.links ?? []).filter((_, i) => i !== idx);
    const res = await updateProject(slug, { ...workspace.project, links: nextLinks });
    if (res.ok) {
      workspace = { ...workspace, project: res.data };
    }
  }

  async function handleAddTask(e: SubmitEvent) {
    e.preventDefault();
    if (!workspace || !newTaskTitle.trim()) return;
    const res = await createTask({
      title: newTaskTitle.trim(),
      project: slug,
      status: "todo",
      priority: "medium",
    });
    if (res.ok) {
      workspace = { ...workspace, tasks: [...workspace.tasks, res.data] };
      newTaskTitle = "";
      toast.success("Added project task");
    }
  }

  async function moveTask(task: TaskRecord, delta: -1 | 1) {
    if (!workspace) return;
    const nextIdx = STATUS_ORDER.indexOf(task.status) + delta;
    if (nextIdx < 0 || nextIdx >= STATUS_ORDER.length) return;
    const nextStatus = STATUS_ORDER[nextIdx];
    workspace = {
      ...workspace,
      tasks: workspace.tasks.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)),
    };
    await updateTask(task.id, { status: nextStatus });
  }

  async function removeTask(task: TaskRecord) {
    if (!workspace) return;
    workspace = { ...workspace, tasks: workspace.tasks.filter((t) => t.id !== task.id) };
    await deleteTask(task.id);
  }

  function openPostInStudio(post: ContentRecord) {
    app.activeDraftId = post.id;
    app.studioDraft = contentRecordToMarkdown(post);
    app.navigate("/studio");
  }

  function newPostForProject() {
    if (!workspace) return;
    app.openStudioWithRepo({
      slug,
      name: workspace.project.title || slug,
      summary: workspace.project.summary || "",
      tech: workspace.project.tech ?? [],
      latest_tag: workspace.project.latest_tag,
    });
  }

  async function handleCreateIssue(e: SubmitEvent) {
    e.preventDefault();
    const fullRepo = workspace?.github?.nameWithOwner || workspace?.github?.repo;
    if (!fullRepo || !newIssueTitle.trim() || creatingIssue) return;
    creatingIssue = true;
    const res = await createGitHubIssue({ repo: fullRepo, title: newIssueTitle.trim() });
    creatingIssue = false;
    if (res.ok && res.data.ok) {
      newIssueTitle = "";
      toast.success("Created GitHub issue");
      const issuesRes = await fetchGitHubIssues(fullRepo);
      if (issuesRes.ok) {
        ghIssues = Array.isArray(issuesRes.data)
          ? issuesRes.data
          : (issuesRes.data.issues ?? []);
      }
    }
  }

  async function handleCloseIssue(num: number) {
    const fullRepo = workspace?.github?.nameWithOwner || workspace?.github?.repo;
    if (!fullRepo) return;
    const res = await closeGitHubIssue(fullRepo, num);
    if (res.ok) {
      ghIssues = ghIssues.filter((i) => i.number !== num);
      toast.success(`Closed #${num}`);
    }
  }
</script>

<div class="space-y-6">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <button
      type="button"
      onclick={() => app.navigate("/radar")}
      class="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-muted transition-colors duration-110 hover:text-ink"
    >
      <ArrowLeft class="h-3.5 w-3.5" strokeWidth={1.85} />
      <span>Back to Radar</span>
    </button>

    {#if workspace}
      <div class="flex flex-wrap items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          onclick={() =>
            app.openAsk(
              `Project: ${workspace?.project.title} (${slug})\nSummary: ${workspace?.project.summary}\nREADME:\n${(workspace?.readme_markdown ?? "").slice(0, 1800)}`,
            )}
        >
          <Sparkles class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
          <span>Ask AI</span>
        </Button>
        <Button variant="ghost" size="sm" onclick={() => void togglePin()}>
          <Pin class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>{workspace.project.pinned ? "Unpin" : "Pin"}</span>
        </Button>
        <Button variant="ghost" size="sm" onclick={() => void toggleArchive()}>
          <Archive class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>{workspace.project.status === "archived" ? "Restore" : "Archive"}</span>
        </Button>
        <Button variant="accent" size="sm" onclick={newPostForProject}>
          <PenLine class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>New Post</span>
        </Button>
      </div>
    {/if}
  </div>

  {#if loading}
    <div class="flex items-center gap-2.5 py-12 text-sm text-muted">
      <Loader2 class="h-4 w-4 animate-spin text-accent" />
      <span>Loading project workspace...</span>
    </div>
  {:else if offline || !workspace}
    <div class="border-t border-b border-rule py-8 text-sm text-muted">
      {offline
        ? "Backend offline. Start taku-backend to open project workspaces."
        : `Project "${slug}" was not found in StudioVault.`}
    </div>
  {:else}
    <header class="space-y-2 border-b border-rule pb-5">
      <div class="flex flex-wrap items-baseline gap-3">
        <h1 class="font-editorial text-[28px] font-medium leading-[1.16] tracking-[-0.02em] text-ink">
          {workspace.project.title || slug}
        </h1>
        <Badge variant={workspace.project.status === "archived" ? "muted" : "ok"}>
          {workspace.project.status || "active"}
        </Badge>
        {#if workspace.project.pinned}
          <Badge variant="accent">pinned</Badge>
        {/if}
        {#each workspace.project.tech ?? [] as t (t)}
          <Badge variant="muted">{t}</Badge>
        {/each}
      </div>
      {#if workspace.project.summary}
        <p class="max-w-[72ch] text-sm text-ink-2">{cleanSummary(workspace.project.summary)}</p>
      {/if}
      <div class="flex flex-wrap items-center gap-1.5 pt-2">
        <Button
          variant="ghost"
          size="sm"
          loading={runningWorkflow === "kit"}
          onclick={() => void handleLaunchKit()}
        >
          <Sparkles class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
          <span>Launch Kit</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          loading={runningWorkflow === "adr"}
          onclick={() => void handleAutoAdr()}
        >
          <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Auto-ADR</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          loading={runningWorkflow === "bundle"}
          onclick={() => void handleCampaignBundle()}
        >
          <ExternalLink class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Campaign Bundle</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          loading={runningWorkflow === "release"}
          onclick={() => void handleQueueRelease()}
        >
          <GitBranch class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Queue Release</span>
        </Button>
        {#if worktreeCount > 1}
          <Badge variant="muted">{worktreeCount} worktrees</Badge>
        {/if}
      </div>
    </header>

    {#if launchKit}
      <div class="space-y-3 rounded-[var(--radius-panel)] border border-accent/40 bg-surface p-4 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="font-medium text-ink">Launch Kit ({launchKit.commits.length} commits)</span>
            <Badge variant="accent">ready</Badge>
          </div>
          <button
            type="button"
            onclick={() => (launchKit = null)}
            class="cursor-pointer font-code text-[11px] text-muted hover:text-ink"
          >
            dismiss
          </button>
        </div>
        <div class="grid gap-3 md:grid-cols-3">
          <div class="space-y-2 rounded-[var(--radius-control)] border border-rule bg-sunken p-3">
            <div class="flex items-center justify-between">
              <span class="font-code text-[11px] font-medium text-ink">LinkedIn</span>
              <button
                type="button"
                onclick={() => launchKit && openKitInStudio("linkedin", launchKit.linkedin)}
                class="cursor-pointer font-code text-[10px] text-accent-ink hover:underline"
              >
                Open in Studio
              </button>
            </div>
            <pre class="max-h-36 overflow-y-auto whitespace-pre-wrap text-[11px] text-ink-2">{launchKit.linkedin}</pre>
          </div>
          <div class="space-y-2 rounded-[var(--radius-control)] border border-rule bg-sunken p-3">
            <div class="flex items-center justify-between">
              <span class="font-code text-[11px] font-medium text-ink">X Thread</span>
              <button
                type="button"
                onclick={() =>
                  launchKit && openKitInStudio("x", launchKit.x_thread.join("\n\n"))}
                class="cursor-pointer font-code text-[10px] text-accent-ink hover:underline"
              >
                Open in Studio
              </button>
            </div>
            <pre class="max-h-36 overflow-y-auto whitespace-pre-wrap text-[11px] text-ink-2">{launchKit.x_thread.join("\n\n")}</pre>
          </div>
          <div class="space-y-2 rounded-[var(--radius-control)] border border-rule bg-sunken p-3">
            <div class="flex items-center justify-between">
              <span class="font-code text-[11px] font-medium text-ink">Reddit</span>
              <button
                type="button"
                onclick={() => launchKit && openKitInStudio("reddit", launchKit.reddit)}
                class="cursor-pointer font-code text-[10px] text-accent-ink hover:underline"
              >
                Open in Studio
              </button>
            </div>
            <pre class="max-h-36 overflow-y-auto whitespace-pre-wrap text-[11px] text-ink-2">{launchKit.reddit}</pre>
          </div>
        </div>
      </div>
    {/if}

    <Tabs.Root bind:value={activeTab} class="space-y-6">
      <Tabs.List class="inline-flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-1">
        <Tabs.Trigger
          value="overview"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <BookOpen class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Overview & README</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="tasks"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <Kanban class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Tasks ({workspace.tasks.length})</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="posts"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <PenLine class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Posts ({workspace.posts.length})</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="github"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <GitBranch class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>GitHub & Issues</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="diff"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <FileDiff class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Git Diff</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="decisions"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <AlertTriangle class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Decisions & Logs</span>
        </Tabs.Trigger>
      </Tabs.List>

      <Tabs.Content value="overview" class="grid gap-8 lg:grid-cols-[minmax(0,2fr)_340px]">
        <div class="rounded-[var(--radius-panel)] border border-rule bg-surface p-6 shadow-[var(--shadow-panel)]">
          {#if workspace.readme_markdown}
            <div class="taku-markdown space-y-3 text-sm leading-relaxed text-ink-2">
              <SvelteMarkdown source={cleanReadme(workspace.readme_markdown, workspace.project.repo_url)} />
            </div>
          {:else}
            <p class="text-sm text-muted">
              No README.md found at <span class="font-code">{workspace.project.repo_path || "project path"}</span>.
            </p>
          {/if}
        </div>

        <aside class="space-y-5">
          <div class="space-y-3">
            <h2 class="text-xs font-medium text-ink">Project links</h2>
            {#if (workspace.project.links ?? []).length > 0}
              <ul class="divide-y divide-rule border-t border-b border-rule">
                {#each workspace.project.links ?? [] as link, idx (link.url + idx)}
                  <li class="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      class="inline-flex min-w-0 items-center gap-1.5 text-accent-ink hover:underline"
                    >
                      <Link2 class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
                      <span class="truncate">{link.label}</span>
                    </a>
                    <button
                      type="button"
                      onclick={() => void handleRemoveLink(idx)}
                      aria-label="Remove link"
                      class="cursor-pointer text-muted hover:text-danger"
                    >
                      <Trash2 class="h-3 w-3" />
                    </button>
                  </li>
                {/each}
              </ul>
            {:else}
              <p class="border-t border-b border-rule py-3 text-xs text-muted">
                No custom links added yet.
              </p>
            {/if}

            <form onsubmit={(e) => void handleAddLink(e)} class="space-y-2">
              <Input
                surface="sunken"
                bind:value={newLinkLabel}
                placeholder="Label (Docs, Figma, Staging)"
                class="h-8 text-xs"
              />
              <Input
                surface="sunken"
                type="url"
                bind:value={newLinkUrl}
                placeholder="https://..."
                class="h-8 font-code text-xs"
              />
              <Button type="submit" variant="default" size="sm">
                <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Add Link</span>
              </Button>
            </form>
          </div>
        </aside>
      </Tabs.Content>

      <Tabs.Content value="tasks" class="space-y-5">
        <form onsubmit={(e) => void handleAddTask(e)} class="flex max-w-lg items-center gap-2">
          <Input
            surface="surface"
            bind:value={newTaskTitle}
            placeholder={`Add a task for ${slug}...`}
            class="flex-1 text-xs"
          />
          <Button type="submit" variant="accent" size="sm">
            <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Add Task</span>
          </Button>
        </form>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          {#each COLUMNS as col (col.id)}
            <div class="flex min-h-[280px] flex-col rounded-[var(--radius-panel)] border border-rule bg-surface shadow-[var(--shadow-panel)]">
              <div class="flex items-center justify-between border-b border-rule px-4 py-2.5 text-xs">
                <span class="font-medium text-ink">{col.label}</span>
                <span class="font-code text-muted tabular-nums">
                  {workspace.tasks.filter((t) => t.status === col.id).length}
                </span>
              </div>
              <ul class="divide-y divide-rule">
                {#each workspace.tasks.filter((t) => t.status === col.id) as task (task.id)}
                  <li class="space-y-2 px-3.5 py-3">
                    <div class="text-xs font-medium text-ink">{task.title}</div>
                    <div class="flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        onclick={() => void moveTask(task, -1)}
                        disabled={col.id === "backlog"}
                        aria-label="Move left"
                        class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
                      >
                        <ArrowLeft class="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onclick={() => void moveTask(task, 1)}
                        disabled={col.id === "done"}
                        aria-label="Move right"
                        class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
                      >
                        <ArrowRight class="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onclick={() => void removeTask(task)}
                        aria-label="Delete task"
                        class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 class="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                {/each}
              </ul>
            </div>
          {/each}
        </div>
      </Tabs.Content>

      <Tabs.Content value="posts" class="space-y-4">
        {#if workspace.posts.length > 0}
          <ul class="divide-y divide-rule border-t border-b border-rule">
            {#each workspace.posts as post (post.id)}
              <li class="flex flex-wrap items-center justify-between gap-3 px-2 py-4 transition-colors duration-100 hover:bg-surface/65">
                <div class="min-w-0 space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-editorial text-lg font-medium text-ink">
                      {post.title || post.slug}
                    </span>
                    <Badge variant="muted">{post.platform}</Badge>
                    <Badge variant={post.status === "published" ? "ok" : "accent"}>
                      {post.status}
                    </Badge>
                  </div>
                  {#if post.path}
                    <div class="font-code text-[11px] text-muted">{post.path}</div>
                  {/if}
                </div>
                <Button variant="default" size="sm" onclick={() => openPostInStudio(post)}>
                  <PenLine class="h-3.5 w-3.5" strokeWidth={1.85} />
                  <span>Open in Studio</span>
                </Button>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-5">
            <p class="text-sm text-muted">No drafts or published posts linked to {slug} yet.</p>
            <Button variant="accent" size="sm" onclick={newPostForProject}>
              <PenLine class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Draft First Post</span>
            </Button>
          </div>
        {/if}
      </Tabs.Content>

      <Tabs.Content value="github" class="space-y-5">
        {#if workspace.github?.available}
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-code text-sm font-medium text-ink">
                {workspace.github.nameWithOwner || workspace.github.repo}
              </span>
              {#if workspace.github.visibility}
                <Badge variant="default">{workspace.github.visibility.toLowerCase()}</Badge>
              {/if}
              {#if typeof workspace.github.latestRelease === "string" ? workspace.github.latestRelease : workspace.github.latestRelease?.tagName}
                <Badge variant="accent">
                  {typeof workspace.github.latestRelease === "string"
                    ? workspace.github.latestRelease
                    : workspace.github.latestRelease?.tagName}
                </Badge>
              {/if}
            </div>
            {#if workspace.github.url}
              <a
                href={workspace.github.url}
                target="_blank"
                rel="noreferrer"
                class="inline-flex items-center gap-1.5 text-xs text-accent-ink hover:underline"
              >
                <ExternalLink class="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Open on GitHub</span>
              </a>
            {/if}
          </div>

          <form onsubmit={(e) => void handleCreateIssue(e)} class="flex max-w-lg items-center gap-2">
            <Input
              surface="surface"
              bind:value={newIssueTitle}
              placeholder="Quick-create a GitHub issue..."
              class="flex-1 text-xs"
            />
            <Button type="submit" variant="accent" size="sm" loading={creatingIssue}>
              <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Create Issue</span>
            </Button>
          </form>

          {#if ghIssues.length > 0}
            <ul class="divide-y divide-rule border-t border-b border-rule">
              {#each ghIssues as issue (issue.number)}
                <li class="flex items-center justify-between gap-3 py-3">
                  <div class="flex min-w-0 items-baseline gap-2">
                    <span class="font-code text-xs text-muted tabular-nums">#{issue.number}</span>
                    <span class="truncate text-sm text-ink">{issue.title}</span>
                  </div>
                  <Button variant="ghost" size="sm" onclick={() => void handleCloseIssue(issue.number)}>
                    <CheckCircle2 class="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>Close</span>
                  </Button>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="border-t border-b border-rule py-4 text-sm text-muted">No open issues.</p>
          {/if}
        {:else}
          <p class="border-t border-b border-rule py-5 text-sm text-muted">
            {workspace.github?.reason || "No GitHub remote detected for this project."}
          </p>
        {/if}
      </Tabs.Content>

      <Tabs.Content value="diff" class="space-y-5">
        {#if gitDiff?.available}
          <div class="flex flex-wrap items-center gap-3 border-b border-rule pb-3">
            {#if gitDiff.branch}
              <Badge variant="accent">{gitDiff.branch}</Badge>
            {/if}
            <span class="font-code text-xs text-muted">
              {(gitDiff.commits ?? []).length} recent commits
            </span>
          </div>

          {#if gitDiff.commits && gitDiff.commits.length > 0}
            <pre class="overflow-x-auto rounded-[var(--radius-panel)] border border-rule bg-surface p-4 font-code text-xs leading-relaxed text-ink-2">{gitDiff.commits.join("\n")}</pre>
          {/if}

          {#if gitDiff.diff}
            <div class="max-h-[460px] overflow-auto rounded-[var(--radius-panel)] border border-rule bg-sunken p-3 font-code text-xs leading-relaxed">
              {#each gitDiff.diff.split(/\r?\n/) as line, idx (idx)}
                <div
                  class={line.startsWith("+") && !line.startsWith("+++")
                    ? "bg-ok-soft/45 px-2 text-ok"
                    : line.startsWith("-") && !line.startsWith("---")
                      ? "bg-danger-soft/45 px-2 text-danger"
                      : line.startsWith("@@")
                        ? "px-2 text-accent-ink"
                        : "px-2 text-ink-2"}
                >
                  {line || " "}
                </div>
              {/each}
            </div>
          {:else}
            <p class="border-t border-b border-rule py-4 text-sm text-muted">
              Working tree clean — no diff output.
            </p>
          {/if}
        {:else}
          <p class="border-t border-b border-rule py-5 text-sm text-muted">
            {gitDiff?.reason || "No local git repository linked to this project."}
          </p>
        {/if}
      </Tabs.Content>

      <Tabs.Content value="decisions" class="space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-medium text-ink">Design Decisions</h2>
          <Button variant="default" size="sm" onclick={() => (app.logsOpen = true)}>
            <AlertTriangle class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
            <span>Open Diagnostic Logs</span>
          </Button>
        </div>

        {#if workspace.decisions.length > 0}
          <ul class="divide-y divide-rule border-t border-b border-rule">
            {#each workspace.decisions as d (d.slug)}
              <li class="flex flex-wrap items-baseline justify-between gap-3 py-4">
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-editorial text-lg font-medium text-ink">{d.title}</span>
                    {#if d.chosen}
                      <Badge variant="accent" class="whitespace-normal break-words">{d.chosen}</Badge>
                    {/if}
                  </div>
                  {#if d.body}
                    <p class="text-sm text-ink-2">{d.body}</p>
                  {/if}
                </div>
                <a
                  href={obsidianUrl(d.path || `decisions/${d.slug}.md`)}
                  class="inline-flex items-center gap-1 text-xs text-accent-ink hover:underline"
                >
                  <ExternalLink class="h-3 w-3" strokeWidth={1.85} />
                  <span>Obsidian</span>
                </a>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="border-t border-b border-rule py-4 text-sm text-muted">
            No decisions recorded for {slug}.
          </p>
        {/if}
      </Tabs.Content>
    </Tabs.Root>
  {/if}
</div>
