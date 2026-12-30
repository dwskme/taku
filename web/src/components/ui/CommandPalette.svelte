<script lang="ts">
  import { Command, Dialog } from "bits-ui";
  import {
    BookOpen,
    Compass,
    ExternalLink,
    Film,
    Layers,
    Moon,
    PenLine,
    Plus,
    RefreshCw,
    ShieldCheck,
    Sparkles,
    Sun,
    Terminal,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import { scanRadar } from "../../lib/api";
  import { obsidianUrl } from "../../lib/obsidian";
  import { app } from "../../lib/state.svelte";

  $effect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        app.commandOpen = !app.commandOpen;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function go(path: string) {
    app.navigate(path);
    app.commandOpen = false;
  }

  async function triggerSeedDemo() {
    app.commandOpen = false;
    const res = await app.seedDemo();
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
    <Dialog.Overlay
      class="fixed inset-0 z-50 transition-opacity"
      style="background: var(--scrim);"
    />
    <Dialog.Content
      class="fixed left-1/2 top-[18%] z-50 w-[min(92vw,520px)] -translate-x-1/2 overflow-hidden rounded-sm border hairline shadow-lg"
      style="background: var(--surface); color: var(--ink);"
    >
      <Dialog.Title class="sr-only">Command menu</Dialog.Title>
      <Command.Root class="flex flex-col">
        <Command.Input
          placeholder="Jump to a room or run an action..."
          class="w-full border-b hairline bg-transparent px-4 py-3 text-sm focus:outline-none"
        />
        <Command.List class="max-h-80 overflow-y-auto p-2">
          <Command.Empty class="px-3 py-6 text-center text-xs text-[var(--muted)]">
            No matching commands.
          </Command.Empty>

          <Command.Group>
            <Command.GroupHeading>Rooms</Command.GroupHeading>
            <Command.Item
              value="desk home focus"
              onSelect={() => go("/")}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <Compass class="h-4 w-4 text-[var(--muted)]" />
              <span>Desk</span>
            </Command.Item>
            <Command.Item
              value="radar repositories projects"
              onSelect={() => go("/radar")}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <Terminal class="h-4 w-4 text-[var(--muted)]" />
              <span>Project Radar</span>
            </Command.Item>
            <Command.Item
              value="studio content linkedin x reddit blog"
              onSelect={() => go("/studio")}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <PenLine class="h-4 w-4 text-[var(--muted)]" />
              <span>Content Studio</span>
            </Command.Item>
            <Command.Item
              value="library search fts5 notes"
              onSelect={() => go("/library")}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <BookOpen class="h-4 w-4 text-[var(--muted)]" />
              <span>Knowledge Library</span>
            </Command.Item>
            <Command.Item
              value="visual diagrams decisions d2 typst"
              onSelect={() => go("/visual")}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <Layers class="h-4 w-4 text-[var(--muted)]" />
              <span>Visual Lab</span>
            </Command.Item>
            <Command.Item
              value="media storyboard vhs video webhooks"
              onSelect={() => go("/media")}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <Film class="h-4 w-4 text-[var(--muted)]" />
              <span>Offline Media Lab</span>
            </Command.Item>
          </Command.Group>

          <Command.Separator class="my-1.5 h-px bg-[var(--rule)]" />

          <Command.Group>
            <Command.GroupHeading>Actions</Command.GroupHeading>
            <Command.Item
              value="load demo workspace seed investor sample"
              onSelect={() => void triggerSeedDemo()}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <Sparkles class="h-4 w-4 text-[var(--accent)]" />
              <span>Load Demo Workspace</span>
            </Command.Item>
            <Command.Item
              value="new draft create post"
              onSelect={() => {
                app.commandOpen = false;
                app.startNewDraft();
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <Plus class="h-4 w-4 text-[var(--muted)]" />
              <span>New draft in Studio</span>
            </Command.Item>
            <Command.Item
              value="scan repositories radar"
              onSelect={() => void triggerScan()}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <RefreshCw class="h-4 w-4 text-[var(--muted)]" />
              <span>Scan local repositories</span>
            </Command.Item>
            <Command.Item
              value="pending approvals review queue"
              onSelect={() => {
                app.commandOpen = false;
                app.approvalsOpen = true;
                void app.refreshApprovals();
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <ShieldCheck class="h-4 w-4 text-[var(--accent)]" />
              <span>Open pending approvals</span>
            </Command.Item>
            <Command.Item
              value="toggle theme alabaster obsidian dark light"
              onSelect={() => {
                app.toggleTheme();
                app.commandOpen = false;
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              {#if app.theme === "alabaster"}
                <Moon class="h-4 w-4 text-[var(--muted)]" />
                <span>Switch to Obsidian theme</span>
              {:else}
                <Sun class="h-4 w-4 text-[var(--muted)]" />
                <span>Switch to Alabaster theme</span>
              {/if}
            </Command.Item>
            <Command.Item
              value="open obsidian vault"
              onSelect={() => {
                app.commandOpen = false;
                window.location.href = obsidianUrl();
              }}
              class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm"
            >
              <ExternalLink class="h-4 w-4 text-[var(--muted)]" />
              <span>Open StudioVault in Obsidian</span>
            </Command.Item>
          </Command.Group>
        </Command.List>
      </Command.Root>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
