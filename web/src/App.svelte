<script lang="ts">
  import Shell from "./components/Shell.svelte";
  import { app } from "./lib/state.svelte";
  import DeskPage from "./pages/DeskPage.svelte";
  import LibraryPage from "./pages/LibraryPage.svelte";
  import MediaPage from "./pages/MediaPage.svelte";
  import RadarPage from "./pages/RadarPage.svelte";
  import SettingsPage from "./pages/SettingsPage.svelte";
  import StudioPage from "./pages/StudioPage.svelte";
  import VisualPage from "./pages/VisualPage.svelte";
</script>

<Shell>
  {#if app.pathname === "/radar"}
    <RadarPage />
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
