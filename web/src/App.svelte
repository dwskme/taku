<script lang="ts">
  import Shell from "./components/Shell.svelte";
  import { app } from "./lib/state.svelte";
  import BoardPage from "./pages/BoardPage.svelte";
  import DeskPage from "./pages/DeskPage.svelte";
  import LibraryPage from "./pages/LibraryPage.svelte";
  import MediaPage from "./pages/MediaPage.svelte";
  import ProjectWorkspacePage from "./pages/ProjectWorkspacePage.svelte";
  import RadarPage from "./pages/RadarPage.svelte";
  import SettingsPage from "./pages/SettingsPage.svelte";
  import StudioPage from "./pages/StudioPage.svelte";
  import VisualPage from "./pages/VisualPage.svelte";

  const projectSlug = $derived.by(() => {
    const match = app.pathname.match(/^\/projects\/([^/]+)$/);
    return match ? decodeURIComponent(match[1]) : null;
  });
</script>

<Shell>
  {#if projectSlug}
    <ProjectWorkspacePage slug={projectSlug} />
  {:else if app.pathname === "/radar"}
    <RadarPage />
  {:else if app.pathname === "/board"}
    <BoardPage />
  {:else if app.pathname === "/studio"}
    <StudioPage />
  {:else if app.pathname === "/library"}
    <LibraryPage />
  {:else if app.pathname === "/visual"}
    <VisualPage />
  {:else if app.pathname === "/media"}
    <MediaPage />
  {:else if app.pathname === "/settings"}
    <SettingsPage />
  {:else}
    <DeskPage />
  {/if}
</Shell>
