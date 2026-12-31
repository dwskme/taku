<script lang="ts">
  import { Dialog } from "bits-ui";
  import { Loader2, Plus, X } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import { createTask, saveContent, saveLibraryNote, slugifyTitle, toggleOrAddFocus } from "../../lib/api";
  import { app } from "../../lib/state.svelte";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";
  import Input from "./Input.svelte";
  import Textarea from "./Textarea.svelte";

  type CaptureTarget = "focus" | "task" | "draft" | "note";

  let target = $state<CaptureTarget>("task");
  let title = $state("");
  let body = $state("");
  let saving = $state(false);

  async function submitCapture(e: SubmitEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;
    saving = true;
    const project = app.activeProject || "";

    if (target === "focus") {
      const res = await toggleOrAddFocus(cleanTitle, false);
      saving = false;
      if (res.ok) {
        app.deskVersion += 1;
        toast.success("Captured focus item");
      } else if (res.offline) {
        toast.info("Backend offline");
        return;
      } else {
        toast.error(`Capture failed (${res.status})`);
        return;
      }
    } else if (target === "task") {
      const res = await createTask({
        title: cleanTitle,
        status: "todo",
        project,
        priority: "medium",
        notes: body.trim() || undefined,
      });
      saving = false;
      if (res.ok) {
        toast.success(`Added task "${cleanTitle}"`);
      } else if (res.offline) {
        toast.info("Backend offline");
        return;
      } else {
        toast.error(`Capture failed (${res.status})`);
        return;
      }
    } else if (target === "draft") {
      const res = await saveContent({
        slug: slugifyTitle(cleanTitle),
        title: cleanTitle,
        platform: "linkedin",
        status: "draft",
        project,
        body: body.trim() || cleanTitle,
      });
      saving = false;
      if (res.ok) {
        toast.success(`Saved quick draft "${cleanTitle}"`);
      } else if (res.offline) {
        toast.info("Backend offline");
        return;
      } else {
        toast.error(`Capture failed (${res.status})`);
        return;
      }
    } else {
      const slug = slugifyTitle(cleanTitle);
      const res = await saveLibraryNote(slug, {
        title: cleanTitle,
        tags: project ? [project] : [],
        body: body.trim() || cleanTitle,
      });
      saving = false;
      if (res.ok) {
        toast.success(`Saved note "${cleanTitle}"`);
      } else if (res.offline) {
        toast.info("Backend offline");
        return;
      } else {
        toast.error(`Capture failed (${res.status})`);
        return;
      }
    }

    title = "";
    body = "";
    app.quickComposerOpen = false;
  }
</script>

<Dialog.Root bind:open={app.quickComposerOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-dialog-anim fixed left-1/2 top-[16%] z-50 w-[min(92vw,520px)] -translate-x-1/2 space-y-4 rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay p-5 text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Dialog.Title class="font-editorial text-xl font-medium text-ink">
            Quick Composer
          </Dialog.Title>
          {#if app.activeProject}
            <Badge variant="accent">{app.activeProject}</Badge>
          {/if}
        </div>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
          aria-label="Close quick composer"
        >
          <X class="h-4 w-4" strokeWidth={1.85} />
        </Dialog.Close>
      </div>

      <form onsubmit={(e) => void submitCapture(e)} class="space-y-3">
        <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5 text-xs">
          {#each [
            { id: "focus" as const, label: "Focus" },
            { id: "task" as const, label: "Task" },
            { id: "draft" as const, label: "Draft" },
            { id: "note" as const, label: "Note" },
          ] as opt (opt.id)}
            <button
              type="button"
              onclick={() => (target = opt.id)}
              class={target === opt.id
                ? "cursor-pointer rounded-[4px] bg-surface px-2.5 py-1 font-medium text-ink shadow-[var(--shadow-control)]"
                : "cursor-pointer rounded-[4px] px-2.5 py-1 text-muted hover:text-ink"}
            >
              {opt.label}
            </button>
          {/each}
        </div>

        <Input
          surface="sunken"
          bind:value={title}
          placeholder={`Capture a ${target} without leaving your page...`}
          aria-label="Quick capture title"
          class="text-sm"
        />

        {#if target !== "focus"}
          <Textarea
            surface="sunken"
            bind:value={body}
            rows={4}
            placeholder="Optional notes or body..."
            aria-label="Quick capture body"
            class="text-xs"
          />
        {/if}

        <div class="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onclick={() => (app.quickComposerOpen = false)}>
            Cancel
          </Button>
          <Button type="submit" variant="accent" size="sm" loading={saving} disabled={!title.trim()}>
            {#if saving}
              <Loader2 class="h-3.5 w-3.5 animate-spin" />
            {:else}
              <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
            {/if}
            <span>Save {target}</span>
          </Button>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
