<script lang="ts">
  import { FolderGit2, X } from "lucide-svelte";
  import { app } from "../../lib/state.svelte";

  const label = $derived(
    app.activeProject
      ? (app.availableProjects.find((p) => p.slug === app.activeProject)?.title ?? app.activeProject)
      : "",
  );
</script>

{#if app.activeProject}
  <span
    class="inline-flex items-center gap-1.5 rounded-[4px] border border-accent/40 bg-accent-soft px-2 py-0.5 font-code text-[11px] font-medium text-accent-ink"
    title={`Tab scoped to project "${app.activeProject}"`}
  >
    <FolderGit2 class="h-3 w-3 shrink-0" strokeWidth={1.85} />
    <span class="max-w-[140px] truncate">{label}</span>
    <button
      type="button"
      onclick={() => app.setActiveProject("")}
      aria-label={`Clear project scope ${app.activeProject}`}
      class="cursor-pointer rounded-[2px] hover:bg-raised"
    >
      <X class="h-3 w-3" strokeWidth={2} />
    </button>
  </span>
{:else}
  <span
    class="inline-flex items-center gap-1 rounded-[4px] border border-rule bg-sunken px-2 py-0.5 font-code text-[11px] text-muted"
  >
    <FolderGit2 class="h-3 w-3 shrink-0" strokeWidth={1.75} />
    <span>Unscoped</span>
  </span>
{/if}
