<script lang="ts">
  import { Dialog } from "bits-ui";
  import { Check, Copy, FileCode2, Loader2, X } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Button from "./Button.svelte";

  interface Props {
    open?: boolean;
    title: string;
    content: string;
    loading?: boolean;
  }

  let { open = $bindable(false), title, content, loading = false }: Props = $props();
  let copied = $state(false);

  async function copyContent() {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      copied = true;
      toast.success(`Copied ${title}`);
      setTimeout(() => {
        copied = false;
      }, 1500);
    } catch {
      toast.error("Clipboard unavailable");
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-dialog-anim fixed left-1/2 top-[10%] z-50 flex max-h-[80vh] w-[min(92vw,760px)] -translate-x-1/2 flex-col overflow-hidden rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between gap-3 border-b border-rule px-5 py-3.5">
        <div class="flex min-w-0 items-center gap-2">
          <FileCode2 class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.85} />
          <Dialog.Title class="truncate font-code text-xs font-medium text-ink">
            {title}
          </Dialog.Title>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <Button variant="default" size="sm" disabled={loading || !content} onclick={() => void copyContent()}>
            {#if copied}
              <Check class="h-3.5 w-3.5 text-ok" strokeWidth={1.85} />
              <span>Copied</span>
            {:else}
              <Copy class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Copy</span>
            {/if}
          </Button>
          <Dialog.Close
            class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
            aria-label="Close file viewer"
          >
            <X class="h-4 w-4" strokeWidth={1.85} />
          </Dialog.Close>
        </div>
      </div>

      <div class="flex-1 overflow-auto bg-sunken p-4">
        {#if loading}
          <div class="flex items-center gap-2 py-8 text-xs text-muted">
            <Loader2 class="h-4 w-4 animate-spin text-accent" />
            <span>Loading {title}...</span>
          </div>
        {:else if !content}
          <p class="py-6 font-code text-xs text-muted">Empty file.</p>
        {:else}
          <pre class="font-code text-xs leading-relaxed text-ink-2 whitespace-pre-wrap break-words">{content}</pre>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
