<script lang="ts">
  import { Dialog } from "bits-ui";
  import { Keyboard, X } from "lucide-svelte";

  interface Props {
    open: boolean;
  }

  let { open = $bindable(false) }: Props = $props();

  const SHORTCUTS = [
    { keys: "⌘ K", desc: "Open Command Palette" },
    { keys: "⌘ ⇧ N", desc: "Open Quick Composer" },
    { keys: "⌘ S", desc: "Save active Studio draft" },
    { keys: "⌘ Enter", desc: "Submit Ask Taku AI prompt" },
    { keys: "?", desc: "Toggle this shortcuts cheat-sheet" },
    { keys: "Esc", desc: "Close active modal, drawer, or popover" },
  ] as const;
</script>

<Dialog.Root bind:open>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-overlay-anim fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-5 py-3.5">
        <div class="flex items-center gap-2">
          <Keyboard class="h-4 w-4 text-accent" strokeWidth={1.85} />
          <Dialog.Title class="font-editorial text-lg font-medium text-ink">
            Keyboard Shortcuts
          </Dialog.Title>
        </div>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
          aria-label="Close shortcuts"
        >
          <X class="h-4 w-4" strokeWidth={1.85} />
        </Dialog.Close>
      </div>
      <ul class="divide-y divide-rule px-5 py-2 text-xs">
        {#each SHORTCUTS as item (item.keys)}
          <li class="flex items-center justify-between gap-4 py-2.5">
            <span class="text-ink-2">{item.desc}</span>
            <kbd class="shrink-0 rounded-[4px] border border-rule bg-sunken px-2 py-0.5 font-code text-[11px] text-ink">
              {item.keys}
            </kbd>
          </li>
        {/each}
      </ul>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
