<script lang="ts">
  import {
    ArrowLeft,
    ArrowRight,
    GitBranch,
    GripVertical,
    Kanban,
    Loader2,
    Plus,
    Sparkles,
    Trash2,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import {
    type TaskPriority,
    type TaskRecord,
    type TaskStatus,
    createTask,
    deleteTask,
    fetchTasks,
    syncGitHubBoard,
    toggleOrAddFocus,
    updateTask,
  } from "../lib/api";
  import { cn } from "../lib/cn";
  import { app } from "../lib/state.svelte";

  const COLUMNS: ReadonlyArray<{ id: TaskStatus; label: string }> = [
    { id: "backlog", label: "Backlog" },
    { id: "todo", label: "To Do" },
    { id: "in_progress", label: "In Progress" },
    { id: "done", label: "Done" },
  ];

  const STATUS_ORDER: readonly TaskStatus[] = ["backlog", "todo", "in_progress", "done"];

  let tasks = $state<TaskRecord[]>([]);
  let projectFilter = $state<string>(app.activeProject || "all");
  let offline = $state(false);
  let adding = $state(false);

  let newTitle = $state("");
  let newProject = $state(app.activeProject || "");
  let newPriority = $state<TaskPriority>("medium");
  let newStatus = $state<TaskStatus>("todo");
  let newDue = $state("");

  $effect(() => {
    if (app.activeProject) {
      projectFilter = app.activeProject;
      newProject = app.activeProject;
    } else {
      projectFilter = "all";
      newProject = "";
    }
  });

  // Drag & Drop state
  let draggingId = $state<string | null>(null);
  let dragOverCol = $state<TaskStatus | null>(null);

  // Bulk triage selection
  let selectedIds = $state<string[]>([]);

  function toggleSelected(id: string) {
    selectedIds = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : [...selectedIds, id];
  }

  async function bulkMove(status: TaskStatus) {
    const ids = [...selectedIds];
    selectedIds = [];
    for (const id of ids) {
      await updateTask(id, { status });
    }
    tasks = tasks.map((t) => (ids.includes(t.id) ? { ...t, status } : t));
    toast.success(`Moved ${ids.length} tasks to ${status}`);
  }

  async function bulkDelete() {
    const ids = [...selectedIds];
    selectedIds = [];
    for (const id of ids) {
      await deleteTask(id);
    }
    tasks = tasks.filter((t) => !ids.includes(t.id));
    toast.success(`Deleted ${ids.length} tasks`);
  }

  // GitHub Board Sync
  let syncRepo = $state("");
  let syncingGh = $state(false);

  async function loadTasks() {
    const res = await fetchTasks();
    if (res.ok) {
      tasks = res.data;
      offline = false;
    } else if (res.offline) {
      offline = true;
    }
  }

  $effect(() => {
    void app.deskVersion;
    void loadTasks();
  });

  const projectFilters = $derived.by(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (t.project) set.add(t.project);
    }
    return ["all", ...Array.from(set).sort()];
  });

  const visibleTasks = $derived(
    projectFilter === "all" ? tasks : tasks.filter((t) => t.project === projectFilter),
  );

  const pulseBars = $derived.by(() => {
    const counts = COLUMNS.map((c) => ({
      id: c.id,
      label: c.label,
      count: visibleTasks.filter((t) => t.status === c.id).length,
    }));
    const max = Math.max(1, ...counts.map((c) => c.count));
    return counts.map((c, idx) => ({
      ...c,
      x: 16 + idx * 140,
      h: Math.max(6, Math.round((c.count / max) * 44)),
    }));
  });

  function tasksFor(status: TaskStatus): TaskRecord[] {
    return visibleTasks.filter((t) => t.status === status);
  }

  async function handleCreate(e: SubmitEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || adding) return;
    adding = true;
    const res = await createTask({
      title,
      project: newProject.trim() || app.activeProject || "general",
      priority: newPriority,
      status: newStatus,
      due: newDue.trim() || undefined,
    });
    adding = false;

    if (res.ok) {
      tasks = [...tasks, res.data];
      newTitle = "";
      newDue = "";
      toast.success("Added task");
      return;
    }
    if (res.offline) toast.info("Backend offline");
    else toast.error(`Create failed (${res.status})`);
  }

  async function setTaskStatus(taskId: string, nextStatus: TaskStatus) {
    const existing = tasks.find((t) => t.id === taskId);
    if (!existing || existing.status === nextStatus) return;
    tasks = tasks.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t));
    const res = await updateTask(taskId, { status: nextStatus });
    if (!res.ok) {
      if (res.offline) toast.info("Updated locally (backend offline)");
      else toast.error(`Update failed (${res.status})`);
    }
  }

  async function moveTask(task: TaskRecord, delta: -1 | 1) {
    const idx = STATUS_ORDER.indexOf(task.status);
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= STATUS_ORDER.length) return;
    await setTaskStatus(task.id, STATUS_ORDER[nextIdx]);
  }

  async function handleDelete(task: TaskRecord) {
    tasks = tasks.filter((t) => t.id !== task.id);
    const res = await deleteTask(task.id);
    if (res.ok) toast.success("Deleted task");
    else if (res.offline) toast.info("Removed locally (backend offline)");
    else toast.error(`Delete failed (${res.status})`);
  }

  async function handleSyncGitHub(e: SubmitEvent) {
    e.preventDefault();
    if (!syncRepo.trim() || syncingGh) return;
    syncingGh = true;
    const res = await syncGitHubBoard(syncRepo.trim());
    syncingGh = false;
    if (res.ok) {
      if (res.data.ok) {
        toast.success(`Synced ${res.data.synced ?? 0} GitHub issues to board`);
        await loadTasks();
      } else {
        toast.error(res.data.error ?? "Sync failed");
      }
      return;
    }
    if (res.offline) toast.info("Backend offline");
    else toast.error(`Sync failed (${res.status})`);
  }
</script>

<div class="space-y-6">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
    <div class="space-y-1.5">
      <div class="flex items-center gap-2.5">
        <div class="flex h-7 w-7 items-center justify-center rounded-[6px] border border-rule bg-raised">
          <Kanban class="h-4 w-4 text-accent" strokeWidth={1.85} />
        </div>
        <h1 class="font-editorial text-[28px] font-medium leading-[1.16] tracking-[-0.02em] text-ink">
          Kanban Board
        </h1>
        <span class="font-code text-xs text-muted tabular-nums">{visibleTasks.length} tasks</span>
      </div>
      <p class="text-sm text-muted">
        Drag cards across columns or sync open GitHub issues into
        <span class="font-code text-ink-2">~/StudioVault/boards/tasks.md</span>.
      </p>
    </div>

    <form onsubmit={(e) => void handleSyncGitHub(e)} class="flex flex-wrap items-center gap-2">
      <Input
        surface="surface"
        bind:value={syncRepo}
        placeholder="owner/repo"
        aria-label="GitHub repo to sync"
        class="h-8.5 w-40 font-code text-xs"
      />
      <Button type="submit" variant="default" size="sm" loading={syncingGh} class="h-8.5">
        {#if syncingGh}
          <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {:else}
          <GitBranch class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
        {/if}
        <span>Sync GitHub Issues</span>
      </Button>
      {#if offline}
        <Badge variant="warn">Offline</Badge>
      {/if}
    </form>
  </header>

  {#if visibleTasks.length > 0}
    <div class="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-panel)] border border-rule bg-surface px-4 py-3 shadow-[var(--shadow-panel)]">
      <div class="space-y-0.5">
        <div class="text-xs font-medium text-ink">Board distribution pulse</div>
        <div class="font-code text-[11px] text-muted tabular-nums">
          {tasksFor("done").length} done / {visibleTasks.length} total
        </div>
      </div>
      <svg viewBox="0 0 580 68" class="h-14 w-full max-w-[440px]" role="img" aria-label="Task distribution pulse">
        {#each pulseBars as bar (bar.id)}
          <rect
            x={bar.x}
            y={50 - bar.h}
            width="96"
            height={bar.h}
            rx="4"
            fill={bar.id === "done" ? "var(--ok)" : bar.id === "in_progress" ? "var(--accent)" : "var(--rule-strong)"}
          />
          <text x={bar.x + 48} y="64" text-anchor="middle" fill="var(--muted)" font-size="10">
            {bar.label} ({bar.count})
          </text>
        {/each}
      </svg>
    </div>
  {:else}
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-rule bg-surface px-4 py-3">
      <p class="text-xs text-muted">
        No tasks yet{projectFilter !== "all" ? ` for ${projectFilter}` : ""}. Add your first task below or sync open GitHub issues.
      </p>
      {#if projectFilter !== "all"}
        <Button variant="ghost" size="sm" onclick={() => (projectFilter = "all")}>
          <span>Show all projects</span>
        </Button>
      {/if}
    </div>
  {/if}

  <div class="flex flex-wrap items-center justify-between gap-4">
    <div class="flex flex-wrap items-center gap-1.5">
      {#each projectFilters as pf (pf)}
        <button
          type="button"
          onclick={() => (projectFilter = pf)}
          class={cn(
            "cursor-pointer rounded-[4px] border px-2.5 py-1 font-code text-xs transition-colors duration-110",
            projectFilter === pf
              ? "border-accent bg-accent-soft font-medium text-accent-ink"
              : "border-rule bg-surface text-muted hover:border-rule-strong hover:text-ink",
          )}
        >
          {pf}
        </button>
      {/each}
    </div>

    <form onsubmit={(e) => void handleCreate(e)} class="flex flex-wrap items-center gap-2">
      <Input
        surface="surface"
        bind:value={newTitle}
        placeholder="New task title..."
        aria-label="New task title"
        class="h-8.5 w-60 text-xs"
      />
      <Input
        surface="surface"
        bind:value={newProject}
        placeholder="Project slug"
        aria-label="Project slug"
        title="Project slug"
        class="h-8.5 w-28 font-code text-xs"
      />
      <Input
        type="date"
        surface="surface"
        bind:value={newDue}
        aria-label="Due date"
        title="Optional due date"
        class="h-8.5 w-32 font-code text-xs"
      />
      <select
        bind:value={newPriority}
        aria-label="Task priority"
        class="h-8.5 rounded-[var(--radius-control)] border border-rule bg-surface px-2.5 font-code text-xs text-ink"
      >
        <option value="low">low</option>
        <option value="medium">medium</option>
        <option value="high">high</option>
      </select>
      <select
        bind:value={newStatus}
        aria-label="Task column"
        class="h-8.5 rounded-[var(--radius-control)] border border-rule bg-surface px-2.5 font-code text-xs text-ink"
      >
        {#each COLUMNS as col (col.id)}
          <option value={col.id}>{col.label}</option>
        {/each}
      </select>
      <Button type="submit" variant="accent" size="sm" loading={adding} class="h-8.5 px-3">
        {#if adding}
          <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {:else}
          <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
        {/if}
        <span>Add</span>
      </Button>
    </form>
  </div>

  {#if selectedIds.length > 0}
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-accent/40 bg-surface px-4 py-2.5 text-xs">
      <span class="font-medium text-ink">{selectedIds.length} selected</span>
      <div class="flex flex-wrap items-center gap-1.5">
        <Button variant="default" size="sm" onclick={() => void bulkMove("todo")}>Move to To Do</Button>
        <Button variant="default" size="sm" onclick={() => void bulkMove("done")}>Move to Done</Button>
        <Button variant="danger" size="sm" onclick={() => void bulkDelete()}>Delete selected</Button>
        <Button variant="ghost" size="sm" onclick={() => (selectedIds = [])}>Clear</Button>
      </div>
    </div>
  {/if}

  <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
    {#each COLUMNS as col (col.id)}
      <div
        role="region"
        aria-label={`${col.label} tasks`}
        ondragover={(e) => {
          e.preventDefault();
          dragOverCol = col.id;
        }}
        ondragleave={() => {
          if (dragOverCol === col.id) dragOverCol = null;
        }}
        ondrop={(e) => {
          e.preventDefault();
          const droppedId = e.dataTransfer?.getData("text/plain") || draggingId;
          dragOverCol = null;
          draggingId = null;
          if (droppedId) void setTaskStatus(droppedId, col.id);
        }}
        class={cn(
          "flex min-h-[360px] flex-col rounded-[var(--radius-panel)] border bg-surface shadow-[var(--shadow-panel)] transition-colors duration-110",
          dragOverCol === col.id ? "border-accent bg-raised/40" : "border-rule",
        )}
      >
        <div class="flex items-center justify-between border-b border-rule px-4 py-3">
          <h2 class="text-xs font-medium text-ink">{col.label}</h2>
          <span class="font-code text-[11px] text-muted tabular-nums">
            {tasksFor(col.id).length}
          </span>
        </div>

        {#if tasksFor(col.id).length === 0}
          <p class="px-4 py-6 text-xs text-muted">Drop a task here or add one above.</p>
        {:else}
          <ul class="max-h-[64vh] divide-y divide-rule overflow-y-auto">
            {#each tasksFor(col.id) as task (task.id)}
              <li
                draggable="true"
                ondragstart={(e) => {
                  draggingId = task.id;
                  e.dataTransfer?.setData("text/plain", task.id);
                }}
                ondragend={() => {
                  draggingId = null;
                  dragOverCol = null;
                }}
                class={cn(
                  "cursor-grab space-y-2 px-4 py-3 transition-colors duration-100 hover:bg-raised/45 active:cursor-grabbing",
                  draggingId === task.id && "opacity-50",
                )}
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="flex min-w-0 items-start gap-1.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(task.id)}
                      onchange={() => toggleSelected(task.id)}
                      aria-label={`Select ${task.title}`}
                      class="mt-0.5 h-3.5 w-3.5 accent-accent cursor-pointer"
                    />
                    <GripVertical class="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                    <span class="text-xs font-medium leading-snug text-ink">{task.title}</span>
                  </div>
                  <Badge
                    variant={task.priority === "high"
                      ? "danger"
                      : task.priority === "medium"
                        ? "warn"
                        : "muted"}
                  >
                    {task.priority}
                  </Badge>
                </div>

                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      onclick={() => {
                        if (task.project) {
                          app.bindTaskProject(task.project);
                          toast.success(`Tab scoped to ${task.project}`);
                        }
                      }}
                      title={task.project ? `Bind this tab to ${task.project}` : "Unscoped task"}
                      class="cursor-pointer font-code text-[11px] text-accent-ink hover:underline"
                    >
                      {task.project || "general"}
                    </button>
                    {#if task.due}
                      <span class="font-code text-[10px] text-muted tabular-nums">{task.due}</span>
                    {/if}
                  </div>

                  <div class="flex items-center gap-1">
                    <button
                      type="button"
                      onclick={() => app.openAskForTask(task.id)}
                      title="Run task with AI decision tree"
                      aria-label="Run task with AI"
                      class="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] border border-accent/40 bg-accent-soft px-1.5 font-code text-[10px] font-medium text-accent-ink hover:opacity-90"
                    >
                      <Sparkles class="h-3 w-3" strokeWidth={1.85} />
                      <span>Run</span>
                    </button>
                    {#if task.status === "done"}
                      <button
                        type="button"
                        onclick={() => app.promoteToDraft(task.title, task.project, "board")}
                        title="Promote completed task to Studio draft"
                        class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-[10px] text-accent-ink hover:border-accent"
                      >
                        Draft
                      </button>
                    {:else}
                      <button
                        type="button"
                        onclick={async () => {
                          const res = await toggleOrAddFocus(task.title, false);
                          if (res.ok) toast.success("Pulled to Desk focus");
                          else if (res.offline) toast.info("Backend offline");
                        }}
                        title="Pull task to Today's focus"
                        class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-[10px] text-muted hover:text-ink"
                      >
                        Focus
                      </button>
                    {/if}
                    <button
                      type="button"
                      onclick={() => void moveTask(task, -1)}
                      disabled={col.id === "backlog"}
                      aria-label="Move task left"
                      class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
                    >
                      <ArrowLeft class="h-3 w-3" strokeWidth={1.85} />
                    </button>
                    <button
                      type="button"
                      onclick={() => void moveTask(task, 1)}
                      disabled={col.id === "done"}
                      aria-label="Move task right"
                      class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
                    >
                      <ArrowRight class="h-3 w-3" strokeWidth={1.85} />
                    </button>
                    <button
                      type="button"
                      onclick={() => void handleDelete(task)}
                      aria-label="Delete task"
                      class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 class="h-3 w-3" strokeWidth={1.85} />
                    </button>
                  </div>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/each}
  </div>
</div>
