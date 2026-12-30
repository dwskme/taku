<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Separator } from "bits-ui";
  import {
    ArrowUpRight,
    BookOpen,
    Command,
    Compass,
    Film,
    Layers,
    Moon,
    PenLine,
    ShieldCheck,
    Sun,
    Terminal,
  } from "lucide-svelte";
  import type { Snippet } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";
  import ApprovalsDrawer from "./ui/ApprovalsDrawer.svelte";
  import CommandPalette from "./ui/CommandPalette.svelte";

  interface Props {
    children: Snippet;
  }

  let { children }: Props = $props();

  const navItems = [
    { to: "/", label: "Desk", icon: Compass },
    { to: "/radar", label: "Radar", icon: Terminal },
    { to: "/studio", label: "Studio", icon: PenLine },
    { to: "/library", label: "Library", icon: BookOpen },
    { to: "/visual", label: "Visual", icon: Layers },
    { to: "/media", label: "Media", icon: Film },
  ] as const;

  $effect(() => {
    void app.refreshHealth();
    void app.refreshApprovals();
  });

  function handleNav(e: MouseEvent, to: string) {
    e.preventDefault();
    app.navigate(to);
  }
</script>

<div class="flex min-h-screen w-full" style="background: var(--bg); color: var(--ink);">
  <aside
    class="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r hairline px-4 py-6"
    style="background: var(--surface);"
  >
    <div class="mb-7 px-2">
      <div class="font-editorial text-2xl font-medium">Taku</div>
      <div class="mt-0.5 flex items-center gap-2 font-code text-[11px] text-[var(--muted)]">
        <span>卓</span>
        <span>v0.7.5-beta</span>
      </div>
    </div>

    <button
      type="button"
      onclick={() => (app.commandOpen = true)}
      class="mb-5 flex items-center justify-between rounded-sm border hairline px-2.5 py-1.5 text-xs text-[var(--muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--ink)] cursor-pointer"
      style="background: var(--bg);"
    >
      <span class="inline-flex items-center gap-2">
        <Command class="h-3.5 w-3.5" />
        <span>Command menu</span>
      </span>
      <kbd class="font-code text-[10px]">⌘K</kbd>
    </button>

    <nav class="flex flex-1 flex-col gap-0.5" aria-label="Workspace navigation">
      {#each navItems as item (item.to)}
        <a
          href={item.to}
          onclick={(e) => handleNav(e, item.to)}
          class="flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm transition-colors"
          style:color={app.pathname === item.to ? "var(--ink)" : "var(--muted)"}
          style:background={app.pathname === item.to ? "var(--surface-raised)" : "transparent"}
          style:font-weight={app.pathname === item.to ? "500" : "400"}
        >
          <item.icon class="h-4 w-4 shrink-0" strokeWidth={1.6} />
          <span>{item.label}</span>
        </a>
      {/each}
    </nav>

    <Separator.Root class="my-4 h-px bg-[var(--rule)]" />

    <div class="flex flex-col gap-2">
      <button
        type="button"
        onclick={() => (app.approvalsOpen = true)}
        class="flex items-center justify-between rounded-sm px-2.5 py-1.5 text-xs text-[var(--muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--ink)] cursor-pointer"
      >
        <span class="inline-flex items-center gap-2">
          <ShieldCheck class="h-3.5 w-3.5 text-[var(--accent)]" />
          <span>Pending approvals</span>
        </span>
        <span class="font-code text-[11px] text-[var(--ink)]">
          <NumberFlow value={app.pendingCount} />
        </span>
      </button>

      <button
        type="button"
        onclick={() => app.toggleTheme()}
        class="flex items-center justify-between rounded-sm border hairline px-2.5 py-1.5 text-xs transition-colors hover:bg-[var(--surface-raised)] cursor-pointer"
        style="color: var(--ink); background: var(--bg);"
      >
        <span>{app.theme === "alabaster" ? "Alabaster" : "Obsidian"}</span>
        {#if app.theme === "alabaster"}
          <Moon class="h-3.5 w-3.5 text-[var(--muted)]" />
        {:else}
          <Sun class="h-3.5 w-3.5 text-[var(--muted)]" />
        {/if}
      </button>
    </div>
  </aside>

  <div class="flex min-w-0 flex-1 flex-col">
    <header
      class="flex h-12 shrink-0 items-center justify-between border-b hairline px-8"
      style="background: var(--bg);"
    >
      <div class="flex items-center gap-4 text-xs">
        <span class="font-code text-[var(--muted)]">~/StudioVault</span>
        <a
          href={obsidianUrl()}
          class="inline-flex items-center gap-1 text-[var(--accent)] transition-opacity hover:opacity-80"
        >
          <span>Open Vault in Obsidian</span>
          <ArrowUpRight class="h-3.5 w-3.5" />
        </a>
      </div>
      <div class="font-code text-xs text-[var(--muted)]">
        {#if app.health}
          <span class="text-[var(--ink)]">online ({app.health.engine})</span>
        {:else}
          <span>offline preview</span>
        {/if}
      </div>
    </header>

    <main class="mx-auto w-full max-w-5xl flex-1 px-8 py-10">
      {@render children()}
    </main>
  </div>
</div>

<Toaster position="bottom-right" theme={app.theme === "obsidian" ? "dark" : "light"} />
<CommandPalette />
<ApprovalsDrawer />
