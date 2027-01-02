<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Dialog, Separator } from "bits-ui";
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
    Menu,
    Moon,
    PanelLeftClose,
    PanelLeftOpen,
    PenLine,
    Radio,
    RefreshCw,
    Search,
    Settings2,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Sun,
    Terminal,
    X,
  } from "lucide-svelte";
  import type { Snippet } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { toast } from "svelte-sonner";
  import { fetchLogs, triggerVaultReindex } from "../lib/api";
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
  import Button from "./ui/Button.svelte";
  import CommandPalette from "./ui/CommandPalette.svelte";
  import ShortcutsModal from "./ui/ShortcutsModal.svelte";
  import Kbd from "./ui/Kbd.svelte";
  import LogsDrawer from "./ui/LogsDrawer.svelte";
  import QueueDrawer from "./ui/QueueDrawer.svelte";
  import QuickComposerModal from "./ui/QuickComposerModal.svelte";
  import SelectMenu from "./ui/SelectMenu.svelte";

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

  const activeTheme = $derived(THEMES.find((t) => t.id === app.theme) ?? THEMES[0]);
  const activeProjectLabel = $derived(
    app.activeProject
      ? (app.availableProjects.find((p) => p.slug === app.activeProject)?.title ?? app.activeProject)
      : "All Projects",
  );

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

  let shortcutsOpen = $state(false);

  $effect(() => {
    if (typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      shortcutsOpen = !shortcutsOpen;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
    void app.pathname;
    void fetchLogs({ limit: 1 }).then((res) => {
      if (res.ok) app.errorLogCount = res.data.error_count;
    });
  });

  $effect(() => {
    void app.refreshHealth();
    void app.refreshApprovals();
    void app.refreshProjectsList();
    void app.refreshProfile();
    void app.refreshQueue();

    if (typeof EventSource === "undefined") {
      app.sseStatus = "offline";
      return;
    }
    const es = new EventSource("/api/events");
    const markLive = () => {
      app.sseStatus = "connected";
      app.lastSyncAt = new Date().toLocaleTimeString();
    };
    const onQueue = () => {
      markLive();
      void app.refreshQueue();
    };
    const onVault = () => {
      markLive();
      app.deskVersion += 1;
      void app.refreshProjectsList();
    };
    const onLog = () => {
      markLive();
      void fetchLogs({ limit: 1 }).then((res) => {
        if (res.ok) app.errorLogCount = res.data.error_count;
      });
    };
    es.onopen = markLive;
    es.onerror = () => {
      app.sseStatus = app.healthStatus === "offline" ? "offline" : "reconnecting";
    };
    es.addEventListener("connected", markLive);
    es.addEventListener("ping", markLive);
    es.addEventListener("queue.updated", onQueue);
    es.addEventListener("vault.changed", onVault);
    es.addEventListener("log.created", onLog);
    return () => {
      es.close();
    };
  });

  function isNavActive(to: string): boolean {
    return app.pathname === to || (to === "/radar" && app.pathname.startsWith("/projects/"));
  }

  async function handleManualReindex() {
    if (app.reindexing) return;
    app.reindexing = true;
    const res = await triggerVaultReindex();
    app.reindexing = false;
    if (res.ok) {
      app.lastSyncAt = new Date().toLocaleTimeString();
      app.deskVersion += 1;
      void app.refreshProjectsList();
      toast.success(`Reindexed ${res.data.indexed} vault records`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Reindex failed (${res.status})`);
    }
  }
  function handleNav(e: MouseEvent, to: string) {
    e.preventDefault();
    app.navigate(to);
  }

  let retryingConnection = $state(false);
  async function handleRetryConnection() {
    if (retryingConnection) return;
    retryingConnection = true;
    await app.refreshHealth();
    if (app.healthStatus === "online") {
      void app.refreshApprovals();
      void app.refreshProjectsList();
      void app.refreshProfile();
      void app.refreshQueue();
    }
    retryingConnection = false;
  }
</script>

{#snippet sidebarBody(compact: boolean, inDrawer: boolean)}
  {#if compact && !inDrawer}
    <div class="mb-4 flex w-full flex-col items-center gap-2">
      <span class="font-code text-sm font-medium text-ink" title="Taku 卓">卓</span>
      <button
        type="button"
        onclick={() => app.toggleSidebar()}
        aria-expanded={!app.sidebarCollapsed}
        aria-controls="taku-sidebar-nav"
        aria-label="Expand sidebar"
        title="Expand sidebar"
        class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-[background-color,color] duration-110 hover:bg-raised hover:text-ink"
      >
        <PanelLeftOpen class="h-4 w-4 shrink-0" strokeWidth={1.85} />
      </button>
    </div>

    <button
      type="button"
      onclick={() => (app.commandOpen = true)}
      aria-label="Search or jump"
      title="Search or jump (⌘K)"
      class="mb-2.5 flex h-8.5 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-rule bg-sunken text-muted transition-[background-color,border-color,color] duration-110 hover:border-rule-strong hover:text-ink active:scale-[0.985]"
    >
      <Search class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
    </button>

    <button
      type="button"
      onclick={() => app.setSidebarCollapsed(false)}
      aria-label="Select active project"
      title={`Project: ${activeProjectLabel}`}
      class="mb-4 flex h-8.5 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-rule bg-sunken text-accent transition-[background-color,border-color] duration-110 hover:border-rule-strong hover:bg-raised"
    >
      <FolderGit2 class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
    </button>
  {:else}
    <div class="mb-4 flex items-center justify-between gap-2 px-2">
      <div class="flex items-baseline gap-2">
        <span class="font-editorial text-2xl font-medium tracking-[-0.025em] text-ink">Taku</span>
        <span class="font-code text-xs text-muted">卓</span>
      </div>
      {#if inDrawer}
        <Dialog.Close
          aria-label="Close navigation menu"
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-[background-color,color] duration-110 hover:bg-raised hover:text-ink"
        >
          <X class="h-4 w-4 shrink-0" strokeWidth={1.85} />
        </Dialog.Close>
      {:else}
        <button
          type="button"
          onclick={() => app.toggleSidebar()}
          aria-expanded={!app.sidebarCollapsed}
          aria-controls="taku-sidebar-nav"
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-[background-color,color] duration-110 hover:bg-raised hover:text-ink"
        >
          <PanelLeftClose class="h-4 w-4 shrink-0" strokeWidth={1.85} />
        </button>
      {/if}
    </div>

    <button
      type="button"
      onclick={() => {
        if (inDrawer) app.mobileNavOpen = false;
        app.commandOpen = true;
      }}
      class="mb-2.5 flex h-8.5 w-full cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 text-[13px] text-muted transition-[background-color,border-color,color] duration-110 hover:border-rule-strong hover:text-ink active:scale-[0.985]"
    >
      <span class="inline-flex items-center gap-2">
        <Search class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
        <span>Search or jump...</span>
      </span>
      <Kbd>⌘K</Kbd>
    </button>

    <div class="mb-4 flex items-center gap-1.5">
      <FolderGit2 class="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.75} />
      <SelectMenu
        value={app.activeProject}
        ariaLabel="Active project session"
        placeholder="All Projects"
        onchange={(val) => app.setActiveProject(val)}
        options={[
          { value: "", label: "All Projects" },
          ...(app.activeProject && !app.availableProjects.some((p) => p.slug === app.activeProject)
            ? [{ value: app.activeProject, label: app.activeProject }]
            : []),
          ...app.availableProjects.map((p) => ({ value: p.slug, label: p.title })),
        ]}
      />
    </div>
  {/if}

  {#if compact && !inDrawer}
    <nav class="flex w-full flex-1 flex-col items-center gap-0.5" aria-label="Workspace navigation">
      {#each navItems.filter((i) => !navPrefs.hiddenRooms.includes(i.to)) as item (item.to)}
        <a
          href={item.to}
          onclick={(e) => handleNav(e, item.to)}
          aria-current={isNavActive(item.to) ? "page" : undefined}
          aria-label={item.label}
          title={item.label}
          class={cn(
            "relative flex h-8.5 w-9 items-center justify-center rounded-[var(--radius-control)] text-[13px]",
            "transition-[background-color,color] duration-110",
            isNavActive(item.to)
              ? "bg-raised font-medium text-ink"
              : "font-normal text-muted hover:bg-raised/65 hover:text-ink",
          )}
        >
          {#if isNavActive(item.to)}
            <span
              class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent"
              aria-hidden="true"
            ></span>
          {/if}
          <item.icon
            class={cn("h-4 w-4 shrink-0", isNavActive(item.to) ? "text-ink" : "text-muted")}
            strokeWidth={app.pathname === item.to ? 2 : 1.85}
          />
        </a>
      {/each}
    </nav>
  {:else}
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
                aria-current={isNavActive(item.to) ? "page" : undefined}
                class={cn(
                  "relative flex h-8.5 items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 text-[13px]",
                  "transition-[background-color,color] duration-110",
                  isNavActive(item.to)
                    ? "bg-raised font-medium text-ink"
                    : "font-normal text-muted hover:bg-raised/65 hover:text-ink",
                )}
              >
                {#if isNavActive(item.to)}
                  <span
                    class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent"
                    aria-hidden="true"
                  ></span>
                {/if}
                <item.icon
                  class={cn("h-4 w-4 shrink-0", isNavActive(item.to) ? "text-ink" : "text-muted")}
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
  {/if}

  <Separator.Root class={cn("my-4 h-px bg-rule", compact && !inDrawer && "w-8")} />

  {#if compact && !inDrawer}
    <div class="flex flex-col items-center gap-2.5">
      <button
        type="button"
        onclick={() => (app.approvalsOpen = true)}
        aria-label="Approvals"
        title={`Approvals (${app.pendingCount})`}
        class="relative flex h-8.5 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-[background-color,color] duration-110 hover:bg-raised hover:text-ink active:scale-[0.985]"
      >
        <ShieldCheck
          class={cn("h-4 w-4 shrink-0", app.pendingCount > 0 ? "text-accent" : "text-muted")}
          strokeWidth={1.85}
        />
        {#if app.pendingCount > 0}
          <span
            class="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-code text-[10px] font-medium leading-none text-accent-on tabular-nums"
          >
            {app.pendingCount}
          </span>
        {/if}
      </button>

      <button
        type="button"
        onclick={() => app.toggleTheme()}
        aria-label="Cycle color theme"
        title={`Theme: ${activeTheme.label} (click to cycle)`}
        class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-rule-strong bg-sunken transition-[transform,border-color] duration-110 hover:scale-105 hover:border-accent active:scale-95"
      >
        <span class={cn("h-4 w-4 rounded-full", activeTheme.swatchClass)} aria-hidden="true"></span>
      </button>
    </div>
  {:else}
    <div class="flex flex-col gap-2.5">
      <button
        type="button"
        onclick={() => {
          if (inDrawer) app.mobileNavOpen = false;
          app.approvalsOpen = true;
        }}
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
        class="grid grid-cols-2 gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-1"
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
              "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[5px] text-xs font-medium transition-[background-color,color] duration-110",
              app.theme === t.id
                ? "bg-surface text-ink shadow-[var(--shadow-control)]"
                : "text-muted hover:text-ink",
            )}
          >
            {#if t.dark}
              <Moon class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            {:else}
              <Sun class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            {/if}
            <span>{t.label}</span>
          </button>
        {/each}
      </div>

      <div class="flex items-center justify-between px-2 pt-0.5 font-code text-[11px] text-muted">
        <span>{activeTheme.label}</span>
        <span class="tabular-nums">v0.10.0-beta</span>
      </div>
    </div>
  {/if}
{/snippet}

<div class="flex min-h-screen w-full bg-canvas text-ink">
  <a
    href="#main-content"
    class="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-[var(--radius-control)] focus:border focus:border-accent focus:bg-surface focus:px-3 focus:py-1.5 focus:text-xs focus:font-medium focus:text-ink focus:shadow-[var(--shadow-overlay)]"
  >
    Skip to main content
  </a>

  <aside
    id="taku-sidebar-nav"
    class={cn(
      "sticky top-0 hidden h-screen shrink-0 flex-col border-r border-rule bg-surface py-5 transition-[width] duration-150 min-[961px]:flex",
      app.sidebarCollapsed ? "w-[64px] items-center px-2" : "w-[232px] px-3.5",
    )}
  >
    {@render sidebarBody(app.sidebarCollapsed, false)}
  </aside>

  <Dialog.Root bind:open={app.mobileNavOpen}>
    <Dialog.Portal>
      <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
      <Dialog.Content
        id="taku-mobile-drawer"
        class="taku-drawer-left-anim fixed inset-y-0 left-0 z-50 flex w-[min(84vw,264px)] flex-col border-r border-rule-strong bg-surface px-3.5 py-5 text-ink shadow-[var(--shadow-overlay)]"
      >
        <Dialog.Title class="sr-only">Workspace navigation</Dialog.Title>
        {@render sidebarBody(false, true)}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>

  <div class="flex min-w-0 flex-1 flex-col">
    <header class="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-rule bg-canvas px-3 sm:px-6 lg:px-8">
      <div class="flex min-w-0 flex-1 items-center gap-2 text-xs sm:gap-3">
        <button
          type="button"
          onclick={() => (app.mobileNavOpen = true)}
          aria-expanded={app.mobileNavOpen}
          aria-controls="taku-mobile-drawer"
          aria-label="Open navigation menu"
          class="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-rule bg-surface text-muted transition-[background-color,border-color,color] duration-110 hover:border-rule-strong hover:text-ink min-[961px]:hidden"
        >
          <Menu class="h-4 w-4 shrink-0" strokeWidth={1.85} />
        </button>

        <span class="min-w-0 max-w-[110px] truncate font-code text-muted sm:max-w-none">~/StudioVault</span>
        <a
          href={obsidianUrl()}
          aria-label="Open StudioVault in Obsidian"
          class="inline-flex shrink-0 items-center gap-1.5 text-accent-ink transition-opacity duration-110 hover:underline"
        >
          <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
          <span class="hidden sm:inline">Open in Obsidian</span>
        </a>
      </div>

      <div class="flex shrink-0 items-center gap-1.5 text-xs sm:gap-2">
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
          <div class="hidden items-center gap-1 lg:inline-flex">
            <span
              class="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] border border-rule bg-surface px-2 font-code text-[11px] text-ink-2"
              title={app.lastSyncAt ? `SSE ${app.sseStatus} (last sync ${app.lastSyncAt})` : `SSE ${app.sseStatus}`}
            >
              <Radio
                class={cn(
                  "h-3.5 w-3.5 shrink-0",
                  app.sseStatus === "connected"
                    ? "text-ok"
                    : app.sseStatus === "offline"
                      ? "text-danger"
                      : "text-warn",
                )}
                strokeWidth={1.85}
              />
              <span>{app.health.engine}</span>
              <span class="text-muted">
                {app.sseStatus === "connected" ? "live" : app.sseStatus}
              </span>
            </span>
            <button
              type="button"
              onclick={() => void handleManualReindex()}
              disabled={app.reindexing}
              aria-label="Reindex vault"
              title={app.lastSyncAt ? `Reindex vault (last sync ${app.lastSyncAt})` : "Reindex vault"}
              class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-rule bg-surface text-muted transition-[background-color,border-color,color] duration-110 hover:border-rule-strong hover:text-ink disabled:opacity-50"
            >
              <RefreshCw
                class={cn("h-3.5 w-3.5", app.reindexing && "animate-spin")}
                strokeWidth={1.85}
              />
            </button>
          </div>
        {:else if app.healthStatus === "offline"}
          <Badge variant="warn">Offline</Badge>
        {:else}
          <span class="hidden whitespace-nowrap font-code text-muted lg:inline">connecting...</span>
        {/if}
      </div>
    </header>

    {#if app.healthStatus === "offline"}
      <div
        role="status"
        aria-live="polite"
        class="flex flex-wrap items-center justify-between gap-3 border-b border-warn/35 bg-warn-soft/55 px-4 py-2 text-xs text-ink sm:px-6 lg:px-8"
      >
        <div class="flex flex-wrap items-center gap-2">
          <AlertTriangle class="h-3.5 w-3.5 shrink-0 text-warn" strokeWidth={1.85} />
          <span class="font-medium text-ink">Backend offline.</span>
          <span class="text-ink-2">
            Start backend: <code class="rounded bg-surface px-1.5 py-0.5 font-code text-[11px] text-ink">bun run studio</code>
          </span>
        </div>
        <Button
          size="sm"
          loading={retryingConnection}
          onclick={() => void handleRetryConnection()}
        >
          <RefreshCw class={cn("h-3 w-3", retryingConnection && "animate-spin")} strokeWidth={1.85} />
          <span>Retry</span>
        </Button>
      </div>
    {/if}

    <main id="main-content" tabindex="-1" class={mainClass}>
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
<QuickComposerModal />
<ShortcutsModal bind:open={shortcutsOpen} />
