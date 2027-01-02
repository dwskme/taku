<script lang="ts">
  import type { Component } from "svelte";
  import Shell from "./components/Shell.svelte";
  import { app } from "./lib/state.svelte";
  import DeskPage from "./pages/DeskPage.svelte";

  const projectSlug = $derived.by(() => {
    const match = app.pathname.match(/^\/projects\/([^/]+)$/);
    return match ? decodeURIComponent(match[1]) : null;
  });

  type PageLoader = () => Promise<{ default: Component<Record<string, unknown>> }>;

  const ROUTE_LOADERS: Record<string, PageLoader> = {
    "/radar": () => import("./pages/RadarPage.svelte") as ReturnType<PageLoader>,
    "/board": () => import("./pages/BoardPage.svelte") as ReturnType<PageLoader>,
    "/studio": () => import("./pages/StudioPage.svelte") as ReturnType<PageLoader>,
    "/library": () => import("./pages/LibraryPage.svelte") as ReturnType<PageLoader>,
    "/visual": () => import("./pages/VisualPage.svelte") as ReturnType<PageLoader>,
    "/media": () => import("./pages/MediaPage.svelte") as ReturnType<PageLoader>,
    "/settings": () => import("./pages/SettingsPage.svelte") as ReturnType<PageLoader>,
  };

  let ActivePage = $state<Component<Record<string, unknown>> | null>(null);
  let loadingKey = $state<string>("");

  const activeKey = $derived(projectSlug ? `project:${projectSlug}` : app.pathname);

  $effect(() => {
    const key = activeKey;
    const loader = projectSlug
      ? (() =>
          import("./pages/ProjectWorkspacePage.svelte") as unknown as ReturnType<PageLoader>)
      : ROUTE_LOADERS[app.pathname];

    if (!loader) {
      ActivePage = null;
      loadingKey = key;
      return;
    }

    let cancelled = false;
    loadingKey = "";
    void loader().then((mod) => {
      if (cancelled) return;
      ActivePage = mod.default;
      loadingKey = key;
    });
    return () => {
      cancelled = true;
    };
  });
</script>

<Shell>
  {#if projectSlug}
    {#if ActivePage && loadingKey === activeKey}
      <ActivePage slug={projectSlug} />
    {:else}
      <div class="py-12 text-xs font-code text-muted">Loading workspace...</div>
    {/if}
  {:else if ROUTE_LOADERS[app.pathname]}
    {#if ActivePage && loadingKey === activeKey}
      <ActivePage />
    {:else}
      <div class="py-12 text-xs font-code text-muted">Loading view...</div>
    {/if}
  {:else}
    <DeskPage />
  {/if}
</Shell>
