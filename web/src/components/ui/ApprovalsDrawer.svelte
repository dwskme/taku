<script lang="ts">
  import { Dialog } from "bits-ui";
  import { Check, ShieldCheck, X } from "lucide-svelte";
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
    <Dialog.Overlay
      class="fixed inset-0 z-50 transition-opacity"
      style="background: var(--scrim);"
    />
    <Dialog.Content
      class="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l hairline shadow-xl"
      style="background: var(--bg); color: var(--ink);"
    >
      <div class="flex items-center justify-between border-b hairline px-6 py-4">
        <div class="flex items-center gap-2">
          <ShieldCheck class="h-4 w-4 text-[var(--accent)]" />
          <Dialog.Title class="font-editorial text-xl font-normal">
            Pending approvals
          </Dialog.Title>
        </div>
        <Dialog.Close
          class="rounded-sm p-1 text-[var(--muted)] transition-colors hover:bg-[var(--surface-raised)] hover:text-[var(--ink)] cursor-pointer"
          aria-label="Close approvals drawer"
        >
          <X class="h-4 w-4" />
        </Dialog.Close>
      </div>

      <div class="flex-1 overflow-y-auto px-6 py-5">
        <Dialog.Description class="mb-5 text-sm leading-relaxed text-[var(--muted)]">
          External publishes and destructive actions pause here until you explicitly approve them.
        </Dialog.Description>

        {#if app.approvalsOffline}
          <p class="border-t border-b hairline py-4 text-sm text-[var(--muted)]">
            Backend offline. Start <span class="font-code">taku-backend</span> on
            <span class="font-code">127.0.0.1:4177</span> to review queued actions.
          </p>
        {:else if app.pendingApprovals.length === 0}
          <p class="border-t border-b hairline py-4 text-sm text-[var(--muted)]">
            Nothing waiting for sign-off.
          </p>
        {:else}
          <ul class="divide-y hairline border-t border-b hairline">
            {#each app.pendingApprovals as item (item.id)}
              <li class="space-y-3 py-4">
                <div class="flex items-baseline justify-between gap-2">
                  <span class="font-code text-xs text-[var(--ink)]">
                    #{String(item.id)}
                  </span>
                  <Badge variant="accent">{item.action}</Badge>
                </div>
                {#if item.summary || item.target_path || item.target}
                  <p class="break-words text-sm text-[var(--muted)]">
                    {item.summary || item.target_path || item.target}
                  </p>
                {/if}
                <div class="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busyId === item.id}
                    onclick={() => void decide(item.id, "approve")}
                  >
                    <Check class="h-3.5 w-3.5" />
                    Approve
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    disabled={busyId === item.id}
                    onclick={() => void decide(item.id, "reject")}
                  >
                    <X class="h-3.5 w-3.5" />
                    Reject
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
