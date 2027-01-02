<script lang="ts">
  import { Dialog } from "bits-ui";
  import { Activity, Loader2, RefreshCw, Square, Trash2, X } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import { cancelQueueJobApi, clearQueueApi } from "../../lib/api";
  import { cn } from "../../lib/cn";
  import { app } from "../../lib/state.svelte";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";

  let refreshing = $state(false);
  let clearing = $state(false);
  let cancelingId = $state<string | null>(null);

  async function refresh() {
    refreshing = true;
    await app.refreshQueue();
    refreshing = false;
  }

  async function handleClearQueue() {
    if (clearing) return;
    clearing = true;
    const res = await clearQueueApi();
    clearing = false;
    if (res.ok) {
      await app.refreshQueue();
      toast.success(`Cleared ${res.data.cleared} finished jobs`);
    } else if (res.offline) {
      app.queueItems = app.queueItems.filter((j) => isActive(j.status));
      toast.info("Cleared locally (backend offline)");
    } else {
      toast.error(`Clear failed (${res.status})`);
    }
  }

  async function cancelJob(id: string) {
    cancelingId = id;
    const res = await cancelQueueJobApi(id);
    cancelingId = null;
    if (res.ok) {
      toast.info("Canceled job");
      await app.refreshQueue();
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Cancel failed (${res.status})`);
    }
  }

  $effect(() => {
    if (app.queueOpen) {
      void refresh();
    }
  });

  function statusVariant(status: string): "accent" | "warn" | "ok" | "danger" {
    if (status === "running") return "accent";
    if (status === "queued" || status === "awaiting_callback") return "warn";
    if (status === "verified_done" || status === "done") return "ok";
    return "danger";
  }

  function isActive(status: string): boolean {
    return status === "running" || status === "queued" || status === "awaiting_callback";
  }
</script>

<Dialog.Root bind:open={app.queueOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[480px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <div class="flex items-center gap-2.5">
          <div class="flex h-7 w-7 items-center justify-center rounded-[6px] border border-rule bg-raised">
            <Activity class="h-4 w-4 text-accent" strokeWidth={1.85} />
          </div>
          <Dialog.Title class="font-editorial text-xl font-medium tracking-[-0.01em] text-ink">
            Live Task Queue
          </Dialog.Title>
          {#if app.activeQueueCount > 0}
            <Badge variant="accent">{app.activeQueueCount} active</Badge>
          {/if}
        </div>
        <div class="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onclick={() => void refresh()} aria-label="Refresh queue">
            <RefreshCw class={cn("h-3.5 w-3.5", refreshing && "animate-spin")} strokeWidth={1.85} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={clearing}
            disabled={app.queueItems.length === 0}
            onclick={() => void handleClearQueue()}
          >
            <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Clear</span>
          </Button>
          <Dialog.Close
            class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
            aria-label="Close live queue"
          >
            <X class="h-4 w-4" strokeWidth={1.85} />
          </Dialog.Close>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto px-6 py-5">
        <Dialog.Description class="mb-5 text-xs leading-relaxed text-muted">
          Tracks active, awaiting callback, verified, failed, canceled, and timed-out requests with
          request IDs and durations.
        </Dialog.Description>

        {#if app.queueItems.length === 0}
          <p class="border-t border-b border-rule py-5 text-sm text-muted">
            Queue is idle. Run a scan, render, or AI prompt to see live progress here.
          </p>
        {:else}
          <ul class="divide-y divide-rule border-t border-b border-rule">
            {#each app.queueItems as job (job.id)}
              <li class="space-y-1.5 py-3.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex min-w-0 items-center gap-2">
                    {#if isActive(job.status)}
                      <Loader2 class="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                    {/if}
                    <span class="truncate text-xs font-medium text-ink">{job.title}</span>
                  </div>
                  <div class="flex shrink-0 items-center gap-1.5">
                    <Badge variant="muted">{job.kind}</Badge>
                    <Badge variant={statusVariant(job.status)}>{job.status}</Badge>
                    {#if job.cancelable && isActive(job.status)}
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={cancelingId === job.id}
                        onclick={() => void cancelJob(job.id)}
                        aria-label={`Cancel ${job.title}`}
                      >
                        <Square class="h-3 w-3" strokeWidth={2} />
                        <span>Cancel</span>
                      </Button>
                    {/if}
                  </div>
                </div>
                <div class="flex flex-wrap items-center gap-3 font-code text-[11px] text-muted">
                  {#if job.request_id}
                    <span>{job.request_id}</span>
                  {/if}
                  {#if typeof job.duration_ms === "number"}
                    <span class="tabular-nums">{job.duration_ms}ms</span>
                  {/if}
                  {#if job.artifact_path}
                    <span class="text-ok">{job.artifact_path}</span>
                  {/if}
                  {#if job.project}
                    <span class="text-accent-ink">{job.project}</span>
                  {/if}
                  {#if job.detail}
                    <span class="truncate">{job.detail}</span>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
