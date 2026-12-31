<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Separator } from "bits-ui";
  import {
    Activity,
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    BookOpen,
    ChevronDown,
    ChevronRight,
    Compass,
    ExternalLink,
    Eye,
    EyeOff,
    Film,
    FolderGit2,
    Kanban,
    Layers,
    PenLine,
    Search,
    Settings2,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Terminal,
  } from "lucide-svelte";
  import type { Snippet } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { fetchLogs } from "../lib/api";
  import { cn } from "../lib/cn";
  import {
    LOCKED_ROOMS,
    type NavGroupId,
    type NavPrefs,
    loadNavPrefs,
    reorderList,
    saveNavPrefs,
    toggleInList,
  } from "../lib/nav-prefs";
  import { obsidianUrl } from "../lib/obsidian";
  import { THEMES, app } from "../lib/state.svelte";
  import ApprovalsDrawer from "./ui/ApprovalsDrawer.svelte";
  import AskAntigravitySheet from "./ui/AskAntigravitySheet.svelte";
  import Badge from "./ui/Badge.svelte";
  import CommandPalette from "./ui/CommandPalette.svelte";
  import Kbd from "./ui/Kbd.svelte";
  import LogsDrawer from "./ui/LogsDrawer.svelte";
  import QueueDrawer from "./ui/QueueDrawer.svelte";

  interface Props {
    children: Snippet;
  }

  let { children }: Props = $props();

  const navItems = [
    { to: "/", label: "Desk", icon: Compass, group: "workspace" as NavGroupId },
    { to: "/radar", label: "Radar", icon: Terminal, group: "workspace" as NavGroupId },
    { to: "/board", label: "Board", icon: Kanban, group: "workspace" as NavGroupId },
    { to: "/studio", label: "Studio", icon: PenLine, group: "create" as NavGroupId },
    { to: "/library", label: "Library", icon: BookOpen, group: "create" as NavGroupId },
    { to: "/visual", label: "Visual", icon: Layers, group: "create" as NavGroupId },
    { to: "/media", label: "Media", icon: Film, group: "create" as NavGroupId },
    { to: "/settings", label: "Settings", icon: SlidersHorizontal, group: "system" as NavGroupId },
  ] as const;

  const NAV_GROUPS: Array<{ id: NavGroupId; label: string }> = [
    { id: "workspace", label: "Workspace" },
    { id: "create", label: "Create" },
    { id: "system", label: "System" },
  ];

  let navPrefs = $state<NavPrefs>(
    loadNavPrefs(typeof window !== "undefined" ? window.localStorage : null),
  );
  let customizeNavOpen = $state(false);

  function updateNavPrefs(next: NavPrefs) {
    navPrefs = next;
    if (typeof window !== "undefined") saveNavPrefs(next, window.localStorage);
  }

  function toggleGroup(id: NavGroupId) {
    updateNavPrefs({ ...navPrefs, collapsedGroups: toggleInList(navPrefs.collapsedGroups, id) });
  }

  function toggleRoomHidden(to: string) {
    if (LOCKED_ROOMS.has(to)) return;
    updateNavPrefs({ ...navPrefs, hiddenRooms: toggleInList(navPrefs.hiddenRooms, to) });
  }

  function moveRoom(to: string, delta: -1 | 1) {
    const idx = navPrefs.roomOrder.indexOf(to);
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= navPrefs.roomOrder.length) return;
    updateNavPrefs({ ...navPrefs, roomOrder: reorderList(navPrefs.roomOrder, idx, nextIdx) });
  }

  function orderedGroupItems(groupId: NavGroupId) {
    return navItems
      .filter((item) => item.group === groupId && !navPrefs.hiddenRooms.includes(item.to))
      .sort((a, b) => {
        const ai = navPrefs.roomOrder.indexOf(a.to);
        const bi = navPrefs.roomOrder.indexOf(b.to);
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      });
  }

  const layoutMode = $derived.by<"editorial" | "index" | "workbench">(() => {
    if (
      app.pathname === "/studio" ||
      app.pathname === "/visual" ||
      app.pathname === "/board" ||
      app.pathname.startsWith("/projects/")
    ) {
      return "workbench";
    }
    if (app.pathname === "/radar" || app.pathname === "/media" || app.pathname === "/settings") {
      return "index";
    }
    return "editorial";
  });

  const mainClass = $derived.by(() => {
    if (layoutMode === "workbench") {
      return "mx-auto w-full max-w-[1680px] flex-1 px-4 py-5 sm:px-6";
    }
    if (layoutMode === "index") {
      return "mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-8 sm:py-8";
    }
    return "mx-auto w-full max-w-[1080px] flex-1 px-4 py-6 sm:px-8 sm:py-10";
  });

  $effect(() => {
    void app.refreshHealth();
    void app.refreshApprovals();
    void app.refreshProjectsList();
    void app.refreshQueue();
    void fetchLogs({ level: "error", limit: 1 }).then((res) => {
      if (res.ok) app.errorLogCount = res.data.error_count;
    });

    if (typeof EventSource === "undefined") return;
    const es = new EventSource("/api/events");
    const onQueue = () => void app.refreshQueue();
    const onVault = () => {
      app.deskVersion += 1;
      void app.refreshProjectsList();
    };
    const onLog = () => {
      void fetchLogs({ level: "error", limit: 1 }).then((res) => {
        if (res.ok) app.errorLogCount = res.data.error_count;
      });
    };
    es.addEventListener("queue.updated", onQueue);
    es.addEventListener("vault.changed", onVault);
    es.addEventListener("log.created", onLog);
    return () => {
      es.close();
    };
  });

  function handleNav(e: MouseEvent, to: string) {
    e.preventDefault();
    app.navigate(to);
  }
</script>

<div class="flex min-h-screen w-full bg-canvas text-ink">
  <aside class="sticky top-0 flex h-screen w-[232px] shrink-0 flex-col border-r border-rule bg-surface px-3.5 py-5">
    <div class="mb-4 flex items-baseline gap-2 px-2">
      <span class="font-editorial text-2xl font-medium tracking-[-0.025em] text-ink">Taku</span>
      <span class="font-code text-xs text-muted">卓</span>
    </div>

    <button
      type="button"
      onclick={() => (app.commandOpen = true)}
      class="mb-2.5 flex h-8.5 w-full cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 text-[13px] text-muted transition-[background-color,border-color,color] duration-110 hover:border-rule-strong hover:text-ink active:scale-[0.985]"
    >
      <span class="inline-flex items-center gap-2">
        <Search class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
        <span>Search or jump...</span>
      </span>
      <Kbd>⌘K</Kbd>
    </button>

    <div class="mb-4 flex items-center gap-1.5 rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 py-1">
      <FolderGit2 class="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.85} />
      <select
        value={app.activeProject}
        onchange={(e) => app.setActiveProject(e.currentTarget.value)}
        aria-label="Active project session"
        class="h-6 min-w-0 flex-1 cursor-pointer bg-transparent font-code text-xs text-ink"
      >
        <option value="">All Projects</option>
        {#each app.availableProjects as p (p.slug)}
          <option value={p.slug}>{p.title}</option>
        {/each}
      </select>
    </div>

    <nav class="flex flex-1 flex-col gap-2 overflow-y-auto" aria-label="Workspace navigation">
      {#each NAV_GROUPS as group (group.id)}
        <div class="space-y-0.5">
          <button
            type="button"
            onclick={() => toggleGroup(group.id)}
            aria-expanded={!navPrefs.collapsedGroups.includes(group.id)}
            class="flex w-full cursor-pointer items-center justify-between px-2 py-1 text-[11px] font-medium text-muted hover:text-ink"
          >
            <span>{group.label}</span>
            {#if navPrefs.collapsedGroups.includes(group.id)}
              <ChevronRight class="h-3 w-3 shrink-0" strokeWidth={1.85} />
            {:else}
              <ChevronDown class="h-3 w-3 shrink-0" strokeWidth={1.85} />
            {/if}
          </button>

          {#if !navPrefs.collapsedGroups.includes(group.id)}
            {#each orderedGroupItems(group.id) as item (item.to)}
              <a
                href={item.to}
                onclick={(e) => handleNav(e, item.to)}
                aria-current={app.pathname === item.to ||
                (item.to === "/radar" && app.pathname.startsWith("/projects/"))
                  ? "page"
                  : undefined}
                class={cn(
                  "relative flex h-8.5 items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 text-[13px]",
                  "transition-[background-color,color] duration-110",
                  app.pathname === item.to ||
                    (item.to === "/radar" && app.pathname.startsWith("/projects/"))
                    ? "bg-raised font-medium text-ink"
                    : "font-normal text-muted hover:bg-raised/65 hover:text-ink",
                )}
              >
                {#if app.pathname === item.to || (item.to === "/radar" && app.pathname.startsWith("/projects/"))}
                  <span
                    class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent"
                    aria-hidden="true"
                  ></span>
                {/if}
                <item.icon
                  class={cn(
                    "h-4 w-4 shrink-0",
                    app.pathname === item.to ||
                      (item.to === "/radar" && app.pathname.startsWith("/projects/"))
                      ? "text-ink"
                      : "text-muted",
                  )}
                  strokeWidth={app.pathname === item.to ? 2 : 1.85}
                />
                <span>{item.label}</span>
              </a>
            {/each}
          {/if}
        </div>
      {/each}

      <div class="pt-1">
        <button
          type="button"
          onclick={() => (customizeNavOpen = !customizeNavOpen)}
          aria-expanded={customizeNavOpen}
          class="flex w-full cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] px-2 py-1 text-[11px] text-muted hover:bg-raised/60 hover:text-ink"
        >
          <Settings2 class="h-3 w-3 shrink-0" strokeWidth={1.85} />
          <span>Customize nav</span>
        </button>

        {#if customizeNavOpen}
          <div class="mt-1 space-y-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-1.5">
            {#each navItems as item (item.to)}
              <div class="flex items-center justify-between gap-1 px-1 py-0.5 text-[11px]">
                <span class={navPrefs.hiddenRooms.includes(item.to) ? "text-muted line-through" : "text-ink-2"}>
                  {item.label}
                </span>
                <div class="flex items-center gap-0.5">
                  <button
                    type="button"
                    onclick={() => moveRoom(item.to, -1)}
                    aria-label={`Move ${item.label} up`}
                    class="cursor-pointer rounded p-0.5 text-muted hover:bg-raised hover:text-ink"
                  >
                    <ArrowUp class="h-3 w-3" strokeWidth={1.85} />
                  </button>
                  <button
                    type="button"
                    onclick={() => moveRoom(item.to, 1)}
                    aria-label={`Move ${item.label} down`}
                    class="cursor-pointer rounded p-0.5 text-muted hover:bg-raised hover:text-ink"
                  >
                    <ArrowDown class="h-3 w-3" strokeWidth={1.85} />
                  </button>
                  {#if !LOCKED_ROOMS.has(item.to)}
                    <button
                      type="button"
                      onclick={() => toggleRoomHidden(item.to)}
                      aria-label={navPrefs.hiddenRooms.includes(item.to) ? `Show ${item.label}` : `Hide ${item.label}`}
                      class="cursor-pointer rounded p-0.5 text-muted hover:bg-raised hover:text-ink"
                    >
                      {#if navPrefs.hiddenRooms.includes(item.to)}
                        <EyeOff class="h-3 w-3" strokeWidth={1.85} />
                      {:else}
                        <Eye class="h-3 w-3" strokeWidth={1.85} />
                      {/if}
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </nav>

    <Separator.Root class="my-4 h-px bg-rule" />

    <div class="flex flex-col gap-2.5">
      <button
        type="button"
        onclick={() => (app.approvalsOpen = true)}
        class="flex h-8.5 w-full cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 text-[13px] text-muted transition-[background-color,color] duration-110 hover:bg-raised hover:text-ink active:scale-[0.985]"
      >
        <span class="inline-flex items-center gap-2">
          <ShieldCheck
            class={cn("h-4 w-4 shrink-0", app.pendingCount > 0 ? "text-accent" : "text-muted")}
            strokeWidth={1.85}
          />
          <span>Approvals</span>
        </span>
        <Badge variant={app.pendingCount > 0 ? "accent" : "muted"}>
          <NumberFlow value={app.pendingCount} />
        </Badge>
      </button>

      <div
        class="flex items-center justify-between gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 py-1.5"
        role="group"
        aria-label="Color theme"
      >
        {#each THEMES as t (t.id)}
          <button
            type="button"
            onclick={() => app.setTheme(t.id)}
            aria-label={`${t.label} theme`}
            aria-pressed={app.theme === t.id}
            title={`${t.label} — ${t.vibe}`}
            class={cn(
              "flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border transition-[transform,border-color] duration-110 hover:scale-105 active:scale-95",
              app.theme === t.id
                ? "border-accent ring-2 ring-accent/40"
                : "border-rule-strong opacity-80 hover:opacity-100",
            )}
          >
            <span class={cn("h-4 w-4 rounded-full", t.swatchClass)} aria-hidden="true"></span>
          </button>
        {/each}
      </div>

      <div class="flex items-center justify-between px-2 pt-0.5 font-code text-[11px] text-muted">
        <span>{THEMES.find((t) => t.id === app.theme)?.label ?? "Blood"}</span>
        <span class="tabular-nums">v0.8.0-beta</span>
      </div>
    </div>
  </aside>

  <div class="flex min-w-0 flex-1 flex-col">
    <header class="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-rule bg-canvas px-4 sm:px-8">
      <div class="flex min-w-0 items-center gap-3 text-xs">
        <span class="max-w-[120px] truncate font-code text-muted sm:max-w-none">~/StudioVault</span>
        <a
          href={obsidianUrl()}
          class="inline-flex shrink-0 items-center gap-1.5 text-accent-ink transition-opacity duration-110 hover:underline"
        >
          <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
          <span class="hidden sm:inline">Open in Obsidian</span>
          <span class="sm:hidden">Obsidian</span>
        </a>
      </div>

      <div class="flex shrink-0 items-center gap-2 text-xs">
        <button
          type="button"
          onclick={() => (app.queueOpen = true)}
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-rule bg-surface px-2 text-xs font-medium text-muted transition-[background-color,border-color,color] duration-110 hover:border-rule-strong hover:text-ink"
          aria-label="Open live task queue"
        >
          <Activity
            class={cn("h-3.5 w-3.5 shrink-0", app.activeQueueCount > 0 ? "text-accent" : "text-muted")}
            strokeWidth={1.85}
          />
          <span class="hidden md:inline">Queue</span>
          {#if app.activeQueueCount > 0}
            <Badge variant="accent">{app.activeQueueCount}</Badge>
          {/if}
        </button>

        <button
          type="button"
          onclick={() => (app.logsOpen = true)}
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-rule bg-surface px-2 text-xs font-medium text-muted transition-[background-color,border-color,color] duration-110 hover:border-rule-strong hover:text-ink"
          aria-label="Open diagnostic logs"
        >
          <AlertTriangle
            class={cn("h-3.5 w-3.5 shrink-0", app.errorLogCount > 0 ? "text-danger" : "text-muted")}
            strokeWidth={1.85}
          />
          <span class="hidden md:inline">Logs</span>
          {#if app.errorLogCount > 0}
            <Badge variant="danger">{app.errorLogCount}</Badge>
          {/if}
        </button>

        <button
          type="button"
          onclick={() => app.openAsk(app.activeProject ? `Active project: ${app.activeProject}` : "")}
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-rule-strong bg-raised/70 px-2.5 text-xs font-medium text-ink shadow-[var(--shadow-control)] transition-[background-color,border-color] duration-110 hover:bg-raised active:scale-[0.98]"
        >
          <Sparkles class="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.85} />
          <span>Ask AI</span>
        </button>

        {#if app.healthStatus === "online" && app.health}
          <span class="hidden font-code text-ink-2 lg:inline">{app.health.engine} engine</span>
        {:else if app.healthStatus === "offline"}
          <Badge variant="warn">Offline</Badge>
        {:else}
          <span class="hidden font-code text-muted lg:inline">connecting...</span>
        {/if}
      </div>
    </header>

    <main class={mainClass}>
      {@render children()}
    </main>
  </div>
</div>

<Toaster position="bottom-right" theme={app.isDark ? "dark" : "light"} />
<CommandPalette />
<ApprovalsDrawer />
<AskAntigravitySheet />
<LogsDrawer />
<QueueDrawer />
