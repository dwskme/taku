<script lang="ts">
  import {
    ArrowLeft,
    ArrowRight,
    Kanban,
    Loader2,
    Plus,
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
  let projectFilter = $state<string>("all");
  let offline = $state(false);
  let adding = $state(false);

  let newTitle = $state("");
  let newProject = $state("taku");
  let newPriority = $state<TaskPriority>("medium");
  let newStatus = $state<TaskStatus>("todo");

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
      project: newProject.trim() || "general",
      priority: newPriority,
      status: newStatus,
    });
    adding = false;

    if (res.ok) {
      tasks = [...tasks, res.data];
      newTitle = "";
      toast.success("Added task");
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Create failed (${res.status})`);
  }

  async function moveTask(task: TaskRecord, delta: -1 | 1) {
    const idx = STATUS_ORDER.indexOf(task.status);
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= STATUS_ORDER.length) return;
    const nextStatus = STATUS_ORDER[nextIdx];

    tasks = tasks.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t));
    const res = await updateTask(task.id, { status: nextStatus });
    if (!res.ok) {
      if (res.offline) toast.info("Updated locally (backend offline)");
      else toast.error(`Update failed (${res.status})`);
    }
  }

  async function handleDelete(task: TaskRecord) {
    tasks = tasks.filter((t) => t.id !== task.id);
    const res = await deleteTask(task.id);
    if (res.ok) {
      toast.success("Deleted task");
    } else if (res.offline) {
      toast.info("Removed locally (backend offline)");
    } else {
      toast.error(`Delete failed (${res.status})`);
    }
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
        Plain Markdown tasks stored in <span class="font-code text-ink-2">~/StudioVault/boards/tasks.md</span>.
      </p>
    </div>

    {#if offline}
      <Badge variant="warn">Offline preview</Badge>
    {/if}
  </header>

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
        placeholder="project"
        aria-label="Task project"
        class="h-8.5 w-28 font-code text-xs"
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

  <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
    {#each COLUMNS as col (col.id)}
      <section class="flex min-h-[360px] flex-col rounded-[var(--radius-panel)] border border-rule bg-surface shadow-[var(--shadow-panel)]">
        <div class="flex items-center justify-between border-b border-rule px-4 py-3">
          <h2 class="text-xs font-medium text-ink">{col.label}</h2>
          <span class="font-code text-[11px] text-muted tabular-nums">
            {tasksFor(col.id).length}
          </span>
        </div>

        {#if tasksFor(col.id).length === 0}
          <p class="px-4 py-6 text-xs text-muted">No tasks in {col.label.toLowerCase()}.</p>
        {:else}
          <ul class="divide-y divide-rule">
            {#each tasksFor(col.id) as task (task.id)}
              <li class="space-y-2 px-4 py-3 transition-colors duration-100 hover:bg-raised/45">
                <div class="flex items-start justify-between gap-2">
                  <span class="text-xs font-medium leading-snug text-ink">{task.title}</span>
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
                  <button
                    type="button"
                    onclick={() => app.navigate(`/projects/${task.project}`)}
                    class="cursor-pointer font-code text-[11px] text-accent-ink hover:underline"
                  >
                    {task.project || "general"}
                  </button>

                  <div class="flex items-center gap-0.5">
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
      </section>
    {/each}
  </div>
</div>
