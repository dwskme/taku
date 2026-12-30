<script lang="ts">
  import { Dialog } from "bits-ui";
  import { Check, Loader2, ShieldCheck, X } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import { approveItem, rejectItem } from "../../lib/api";
  import { app } from "../../lib/state.svelte";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";

  let busyId = $state<string | number | null>(null);

  $effect(() => {
    if (app.approvalsOpen) {
      void app.refreshApprovals();
    }
  });

  async function decide(id: string | number, decision: "approve" | "reject") {
    busyId = id;
    const res = decision === "approve" ? await approveItem(id) : await rejectItem(id);
    busyId = null;

    if (res.ok) {
      toast.success(
        decision === "approve" ? `Approved action #${id}` : `Rejected action #${id}`,
      );
      await Promise.all([app.refreshApprovals(), app.refreshHealth()]);
      return;
    }
    if (res.offline) {
      toast.info("Backend offline. Start taku-backend to resolve approvals.");
      return;
    }
    toast.error(`Action failed (${res.status}): ${res.error}`);
  }
</script>

<Dialog.Root bind:open={app.approvalsOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <div class="flex items-center gap-2.5">
          <ShieldCheck class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
          <Dialog.Title class="font-editorial text-xl font-normal tracking-[-0.01em] text-ink">
            Pending approvals
          </Dialog.Title>
        </div>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-120 hover:bg-raised hover:text-ink"
          aria-label="Close approvals drawer"
        >
          <X class="h-4 w-4" strokeWidth={1.75} />
        </Dialog.Close>
      </div>

      <div class="flex-1 overflow-y-auto px-6 py-5">
        <Dialog.Description class="mb-6 text-sm leading-relaxed text-muted">
          External publishes and consequential actions pause here until you explicitly approve them.
        </Dialog.Description>

        {#if app.approvalsOffline}
          <p class="border-t border-b border-rule py-5 text-sm text-muted">
            Backend offline. Start <span class="font-code text-ink-2">taku-backend</span> on
            <span class="font-code text-ink-2">127.0.0.1:4177</span> to review queued actions.
          </p>
        {:else if app.pendingApprovals.length === 0}
          <p class="border-t border-b border-rule py-5 text-sm text-muted">
            Nothing waiting for sign-off.
          </p>
        {:else}
          <ul class="divide-y divide-rule border-t border-b border-rule">
            {#each app.pendingApprovals as item (item.id)}
              <li class="space-y-3 py-5">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-code text-xs font-medium text-ink tabular-nums">
                    #{String(item.id)}
                  </span>
                  <Badge variant="accent">{item.action}</Badge>
                </div>

                {#if item.summary || item.target_path || item.target}
                  <div class="rounded-[var(--radius-control)] bg-sunken px-3 py-2 font-code text-xs leading-relaxed text-ink-2 break-words">
                    {item.summary || item.target_path || item.target}
                  </div>
                {/if}

                <div class="flex items-center gap-2 pt-1">
                  <Button
                    variant="accent"
                    size="sm"
                    loading={busyId === item.id}
                    onclick={() => void decide(item.id, "approve")}
                  >
                    {#if busyId === item.id}
                      <Loader2 class="h-3.5 w-3.5 animate-spin" />
                    {:else}
                      <Check class="h-3.5 w-3.5" strokeWidth={1.75} />
                    {/if}
                    <span>Approve</span>
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busyId === item.id}
                    onclick={() => void decide(item.id, "reject")}
                  >
                    <X class="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Reject</span>
                  </Button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
