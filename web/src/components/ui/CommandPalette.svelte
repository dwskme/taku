<script lang="ts">
  import { Command, Dialog } from "bits-ui";
  import {
    AlertTriangle,
    BookOpen,
    Calendar,
    Compass,
    ExternalLink,
    Film,
    Kanban,
    Layers,
    Network,
    Palette,
    PenLine,
    Plus,
    RefreshCw,
    Scissors,
    Search,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Terminal,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import { scanRadar } from "../../lib/api";
  import { obsidianUrl } from "../../lib/obsidian";
  import { app } from "../../lib/state.svelte";
  import Button from "./Button.svelte";
  import Kbd from "./Kbd.svelte";

  let demoConfirmOpen = $state(false);
  let seedingDemo = $state(false);

  $effect(() => {
    let chordTimer: ReturnType<typeof setTimeout> | null = null;
    let awaitingGo = false;

    const resetChord = () => {
      awaitingGo = false;
      if (chordTimer) {
        clearTimeout(chordTimer);
        chordTimer = null;
      }
    };

    const isEditable = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        resetChord();
        app.openQuickComposer();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        resetChord();
        app.commandOpen = !app.commandOpen;
        return;
      }

      if (app.commandOpen || app.approvalsOpen || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (isEditable(e.target)) return;

      const key = e.key.toLowerCase();
      if (awaitingGo) {
        const routes: Record<string, string> = {
          d: "/",
          r: "/radar",
          b: "/board",
          s: "/studio",
          l: "/library",
          v: "/visual",
          m: "/media",
          t: "/settings",
        };
        if (routes[key]) {
          e.preventDefault();
          app.navigate(routes[key]);
        }
        resetChord();
        return;
      }

      if (key === "g") {
        awaitingGo = true;
        chordTimer = setTimeout(resetChord, 900);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      resetChord();
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  function go(path: string) {
    app.navigate(path);
    app.commandOpen = false;
  }

  async function triggerSeedDemo() {
    if (seedingDemo) return;
    seedingDemo = true;
    const res = await app.seedDemo();
    seedingDemo = false;
    demoConfirmOpen = false;
    if (res.ok) {
      toast.success(`Loaded demo workspace (${res.data.seeded} files seeded)`);
      app.navigate("/");
    } else if (res.offline) {
      toast.info("Backend offline. Start taku-backend to load demo workspace.");
    } else {
      toast.error(`Demo seed failed (${res.status})`);
    }
  }

  async function triggerScan() {
    app.commandOpen = false;
    app.navigate("/radar");
    const res = await scanRadar();
    if (res.ok) {
      toast.success(`Scanned ${res.data.scanned} repositories`);
    } else if (res.offline) {
      toast.info("Backend offline. Showing starter repositories.");
    } else {
      toast.error(`Scan failed (${res.status})`);
    }
  }
</script>

<Dialog.Root bind:open={app.commandOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-dialog-anim fixed left-1/2 top-[14%] z-50 w-[min(92vw,560px)] -translate-x-1/2 overflow-hidden rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <Dialog.Title class="sr-only">Command menu</Dialog.Title>
      <Command.Root class="flex flex-col">
        <div class="flex h-12 items-center gap-2.5 border-b border-rule px-4">
          <Search class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} />
          <Command.Input
            placeholder="Jump to a room or run an action..."
            class="h-full w-full bg-transparent text-sm text-ink placeholder:text-muted/75"
          />
          <Kbd>ESC</Kbd>
        </div>

        <Command.List class="max-h-80 overflow-y-auto p-2">
          <Command.Empty class="px-3 py-8 text-center text-xs text-muted">
            No matching commands.
          </Command.Empty>

          <Command.Group>
            <Command.GroupHeading>
              {app.activeProject ? `Context: ${app.activeProject}` : "Quick Actions"}
            </Command.GroupHeading>
            <Command.Item
              value="quick composer capture modal shortcut"
              onSelect={() => {
                app.commandOpen = false;
                app.openQuickComposer();
              }}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <Plus class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.85} />
                <span>
                  {app.activeProject
                    ? `Quick capture for ${app.activeProject}`
                    : "Quick Composer"}
                </span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>⌘</Kbd>
                <Kbd>⇧</Kbd>
                <Kbd>N</Kbd>
              </span>
            </Command.Item>
            {#if app.activeProject}
              <Command.Item
                value={`new draft ${app.activeProject}`}
                onSelect={() => {
                  app.commandOpen = false;
                  app.startNewDraft();
                }}
                class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
              >
                <PenLine class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
                <span>New draft for {app.activeProject}</span>
              </Command.Item>
              <Command.Item
                value={`open workspace ${app.activeProject}`}
                onSelect={() => go(`/projects/${app.activeProject}`)}
                class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
              >
                <Terminal class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
                <span>Open {app.activeProject} workspace</span>
              </Command.Item>
            {/if}
          </Command.Group>

          <Command.Separator class="my-1.5 h-px bg-rule" />

          <Command.Group>
            <Command.GroupHeading>Rooms</Command.GroupHeading>
            <Command.Item
              value="desk home focus"
              onSelect={() => go("/")}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <Compass class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
                <span>Desk</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>G</Kbd>
                <Kbd>D</Kbd>
              </span>
            </Command.Item>
            <Command.Item
              value="radar repositories projects"
              onSelect={() => go("/radar")}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <Terminal class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.85} />
                <span>Project Radar</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>G</Kbd>
                <Kbd>R</Kbd>
              </span>
            </Command.Item>
            <Command.Item
              value="board kanban tasks todo backlog"
              onSelect={() => go("/board")}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <Kanban class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.85} />
                <span>Kanban Board</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>G</Kbd>
                <Kbd>B</Kbd>
              </span>
            </Command.Item>
            <Command.Item
              value="studio content linkedin x reddit blog"
              onSelect={() => go("/studio")}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <PenLine class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
                <span>Content Studio</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>G</Kbd>
                <Kbd>S</Kbd>
              </span>
            </Command.Item>
            <Command.Item
              value="library search fts5 notes"
              onSelect={() => go("/library")}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <BookOpen class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
                <span>Knowledge Library</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>G</Kbd>
                <Kbd>L</Kbd>
              </span>
            </Command.Item>
            <Command.Item
              value="visual diagrams decisions d2 typst"
              onSelect={() => go("/visual")}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <Layers class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
                <span>Visual Lab</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>G</Kbd>
                <Kbd>V</Kbd>
              </span>
            </Command.Item>
            <Command.Item
              value="media storyboard vhs video webhooks"
              onSelect={() => go("/media")}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <Film class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
                <span>Offline Media Lab</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>G</Kbd>
                <Kbd>M</Kbd>
              </span>
            </Command.Item>
            <Command.Item
              value="settings config toml tools plugins mcp"
              onSelect={() => go("/settings")}
              class="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <SlidersHorizontal class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
                <span>Settings & Plugins</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <Kbd>G</Kbd>
                <Kbd>T</Kbd>
              </span>
            </Command.Item>
          </Command.Group>

          <Command.Separator class="my-1.5 h-px bg-rule" />

          <Command.Group>
            <Command.GroupHeading>Actions</Command.GroupHeading>
            <Command.Item
              value="ask antigravity ai assistant prompt agy"
              onSelect={() => {
                app.commandOpen = false;
                app.openAsk();
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <Sparkles class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.65} />
              <span>Ask Antigravity</span>
            </Command.Item>
            <Command.Item
              value="load demo workspace seed investor sample"
              onSelect={() => {
                app.commandOpen = false;
                demoConfirmOpen = true;
              }}
              class="flex cursor-pointer items-center justify-between gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-warn transition-colors duration-100"
            >
              <span class="inline-flex items-center gap-2.5">
                <AlertTriangle class="h-4 w-4 shrink-0 text-warn" strokeWidth={1.65} />
                <span class="flex flex-col leading-tight">
                  <span>Load Demo Workspace</span>
                  <span class="text-[11px] text-muted">
                    Seeds sample projects, drafts & approvals into your vault
                  </span>
                </span>
              </span>
              <span class="font-code text-[10px] text-warn">confirm</span>
            </Command.Item>
            <Command.Item
              value="new draft create post"
              onSelect={() => {
                app.commandOpen = false;
                app.startNewDraft();
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <Plus class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.85} />
              <span>New draft in Studio</span>
            </Command.Item>
            <Command.Item
              value="editorial calendar schedule studio"
              onSelect={() => {
                app.commandOpen = false;
                app.navigate("/studio");
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <Calendar class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.85} />
              <span>Open Studio & Editorial Calendar</span>
            </Command.Item>
            <Command.Item
              value="web clipper rss snippets library"
              onSelect={() => {
                app.commandOpen = false;
                app.navigate("/library");
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <Scissors class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.85} />
              <span>Web Clipper, RSS & Snippets</span>
            </Command.Item>
            <Command.Item
              value="knowledge graph backlinks wikilinks"
              onSelect={() => {
                app.commandOpen = false;
                app.navigate("/library");
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <Network class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.85} />
              <span>Knowledge Graph & Backlinks</span>
            </Command.Item>
            <Command.Item
              value="scan repositories radar"
              onSelect={() => void triggerScan()}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <RefreshCw class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
              <span>Scan local repositories</span>
            </Command.Item>
            <Command.Item
              value="pending approvals review queue"
              onSelect={() => {
                app.commandOpen = false;
                app.approvalsOpen = true;
                void app.refreshApprovals();
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <ShieldCheck class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.65} />
              <span>Open pending approvals</span>
            </Command.Item>
            <Command.Item
              value="diagnostic error logs jsonl"
              onSelect={() => {
                app.commandOpen = false;
                app.logsOpen = true;
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <AlertTriangle class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.85} />
              <span>Open diagnostic logs</span>
            </Command.Item>
            <Command.Item
              value="cycle theme blood midnight swiss industrial forest mocha dark light"
              onSelect={() => {
                app.toggleTheme();
                app.commandOpen = false;
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <Palette class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.85} />
              <span>Cycle color theme ({app.theme})</span>
            </Command.Item>
            <Command.Item
              value="open obsidian vault"
              onSelect={() => {
                app.commandOpen = false;
                window.location.href = obsidianUrl();
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-ink-2 transition-colors duration-100"
            >
              <ExternalLink class="h-4 w-4 shrink-0 text-muted" strokeWidth={1.65} />
              <span>Open StudioVault in Obsidian</span>
            </Command.Item>
          </Command.Group>
        </Command.List>

        <div class="flex h-8 items-center justify-between border-t border-rule bg-sunken px-4 text-[11px] text-muted">
          <div class="flex items-center gap-4">
            <span class="inline-flex items-center gap-1.5">
              <Kbd>↑↓</Kbd>
              <span>navigate</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <Kbd>↵</Kbd>
              <span>select</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <Kbd>esc</Kbd>
              <span>close</span>
            </span>
          </div>
          <span class="font-code text-[10px]">taku</span>
        </div>
      </Command.Root>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<Dialog.Root bind:open={demoConfirmOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-dialog-anim fixed left-1/2 top-[22%] z-50 w-[min(92vw,440px)] -translate-x-1/2 space-y-4 rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay p-6 text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="space-y-1.5">
        <Dialog.Title class="font-editorial text-xl font-medium text-ink">
          Load Demo Workspace?
        </Dialog.Title>
        <Dialog.Description class="text-xs leading-relaxed text-muted">
          This seeds sample projects, drafts, an architecture SVG, a storyboard, and a pending
          approval into your active vault. Use <span class="font-code text-ink-2">TAKU_VAULT_DIR</span>
          if you want an isolated sandbox.
        </Dialog.Description>
      </div>
      <div class="flex items-center justify-end gap-2 pt-1">
        <Button variant="ghost" size="sm" onclick={() => (demoConfirmOpen = false)}>
          Cancel
        </Button>
        <Button
          variant="danger"
          size="sm"
          loading={seedingDemo}
          onclick={() => void triggerSeedDemo()}
        >
          {seedingDemo ? "Loading..." : "Confirm & Load Demo"}
        </Button>
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
