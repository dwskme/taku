<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { Separator } from "bits-ui";
  import {
    BookOpen,
    Compass,
    ExternalLink,
    Film,
    Layers,
    Moon,
    PenLine,
    Search,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Sun,
    Terminal,
  } from "lucide-svelte";
  import type { Snippet } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { cn } from "../lib/cn";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";
  import ApprovalsDrawer from "./ui/ApprovalsDrawer.svelte";
  import AskAntigravitySheet from "./ui/AskAntigravitySheet.svelte";
  import Badge from "./ui/Badge.svelte";
  import CommandPalette from "./ui/CommandPalette.svelte";
  import Kbd from "./ui/Kbd.svelte";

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
    { to: "/settings", label: "Settings", icon: SlidersHorizontal },
  ] as const;

  const layoutMode = $derived.by<"editorial" | "index" | "workbench">(() => {
    if (app.pathname === "/studio" || app.pathname === "/visual") return "workbench";
    if (app.pathname === "/radar" || app.pathname === "/media" || app.pathname === "/settings") {
      return "index";
    }
    return "editorial";
  });

  const mainClass = $derived.by(() => {
    if (layoutMode === "workbench") {
      return "mx-auto w-full max-w-[1680px] flex-1 px-6 py-5";
    }
    if (layoutMode === "index") {
      return "mx-auto w-full max-w-[1200px] flex-1 px-8 py-8";
    }
    return "mx-auto w-full max-w-[1080px] flex-1 px-8 py-10";
  });

  $effect(() => {
    void app.refreshHealth();
    void app.refreshApprovals();
  });

  function handleNav(e: MouseEvent, to: string) {
    e.preventDefault();
    app.navigate(to);
  }
</script>

<div class="flex min-h-screen w-full bg-canvas text-ink">
  <aside class="sticky top-0 flex h-screen w-[232px] shrink-0 flex-col border-r border-rule bg-surface px-3.5 py-5">
    <div class="mb-5 flex items-baseline gap-2 px-2">
      <span class="font-editorial text-2xl font-normal tracking-[-0.02em] text-ink">Taku</span>
      <span class="font-code text-xs text-muted">卓</span>
    </div>

    <button
      type="button"
      onclick={() => (app.commandOpen = true)}
      class="mb-5 flex h-8.5 w-full cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 text-[13px] text-muted transition-[background-color,border-color,color] duration-120 ease-out hover:border-rule-strong hover:text-ink active:scale-[0.985]"
    >
      <span class="inline-flex items-center gap-2">
        <Search class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span>Search or jump...</span>
      </span>
      <Kbd>⌘K</Kbd>
    </button>

    <nav class="flex flex-1 flex-col gap-0.5" aria-label="Workspace navigation">
      {#each navItems as item (item.to)}
        <a
          href={item.to}
          onclick={(e) => handleNav(e, item.to)}
          aria-current={app.pathname === item.to ? "page" : undefined}
          class={cn(
            "relative flex h-8.5 items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 text-[13px]",
            "transition-[background-color,color] duration-120 ease-out",
            app.pathname === item.to
              ? "bg-raised font-medium text-ink"
              : "font-normal text-muted hover:bg-raised/65 hover:text-ink",
          )}
        >
          {#if app.pathname === item.to}
            <span
              class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-accent"
              aria-hidden="true"
            ></span>
          {/if}
          <item.icon
            class={cn("h-4 w-4 shrink-0", app.pathname === item.to ? "text-ink" : "text-muted")}
            strokeWidth={1.65}
          />
          <span>{item.label}</span>
        </a>
      {/each}
    </nav>

    <Separator.Root class="my-4 h-px bg-rule" />

    <div class="flex flex-col gap-2">
      <button
        type="button"
        onclick={() => (app.approvalsOpen = true)}
        class="flex h-8.5 w-full cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 text-[13px] text-muted transition-[background-color,color] duration-120 ease-out hover:bg-raised hover:text-ink active:scale-[0.985]"
      >
        <span class="inline-flex items-center gap-2">
          <ShieldCheck
            class={cn("h-4 w-4 shrink-0", app.pendingCount > 0 ? "text-accent" : "text-muted")}
            strokeWidth={1.65}
          />
          <span>Approvals</span>
        </span>
        <Badge variant={app.pendingCount > 0 ? "accent" : "muted"}>
          <NumberFlow value={app.pendingCount} />
        </Badge>
      </button>

      <div
        class="grid grid-cols-2 gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5"
        role="group"
        aria-label="Theme mode"
      >
        <button
          type="button"
          onclick={() => {
            if (app.theme !== "alabaster") app.toggleTheme();
          }}
          aria-pressed={app.theme === "alabaster"}
          class={cn(
            "flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[4px] text-xs font-medium",
            "transition-[background-color,color] duration-120 ease-out",
            app.theme === "alabaster"
              ? "bg-surface text-ink shadow-[var(--shadow-control)]"
              : "text-muted hover:text-ink",
          )}
        >
          <Sun class="h-3.5 w-3.5 shrink-0" strokeWidth={1.65} />
          <span>Alabaster</span>
        </button>
        <button
          type="button"
          onclick={() => {
            if (app.theme !== "obsidian") app.toggleTheme();
          }}
          aria-pressed={app.theme === "obsidian"}
          class={cn(
            "flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[4px] text-xs font-medium",
            "transition-[background-color,color] duration-120 ease-out",
            app.theme === "obsidian"
              ? "bg-surface text-ink shadow-[var(--shadow-control)]"
              : "text-muted hover:text-ink",
          )}
        >
          <Moon class="h-3.5 w-3.5 shrink-0" strokeWidth={1.65} />
          <span>Obsidian</span>
        </button>
      </div>

      <div class="flex items-center justify-between px-2 pt-1 font-code text-[11px] text-muted">
        <span>Studio engine</span>
        <span class="tabular-nums">v0.7.5-beta</span>
      </div>
    </div>
  </aside>

  <div class="flex min-w-0 flex-1 flex-col">
    <header class="flex h-12 shrink-0 items-center justify-between border-b border-rule bg-canvas px-8">
      <div class="flex items-center gap-4 text-xs">
        <span class="font-code text-muted">~/StudioVault</span>
        <a
          href={obsidianUrl()}
          class="inline-flex items-center gap-1.5 text-accent-ink transition-opacity duration-120 hover:underline"
        >
          <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.65} />
          <span>Open in Obsidian</span>
        </a>
      </div>

      <div class="flex items-center gap-3 text-xs">
        <button
          type="button"
          onclick={() => app.openAsk()}
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-rule bg-surface px-2.5 text-xs font-medium text-ink shadow-[var(--shadow-control)] transition-[background-color,border-color] duration-120 hover:border-rule-strong hover:bg-raised active:scale-[0.985]"
        >
          <Sparkles class="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.75} />
          <span>Ask Antigravity</span>
        </button>
        {#if app.health}
          <span class="font-code text-ink-2">{app.health.engine} engine</span>
          <span class="font-code text-muted tabular-nums">127.0.0.1:4177</span>
        {:else}
          <Badge variant="warn">Offline preview</Badge>
        {/if}
      </div>
    </header>

    <main class={mainClass}>
      {@render children()}
    </main>
  </div>
</div>

<Toaster position="bottom-right" theme={app.theme === "obsidian" ? "dark" : "light"} />
<CommandPalette />
<ApprovalsDrawer />
<AskAntigravitySheet />
