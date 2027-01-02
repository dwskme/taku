<script lang="ts">
  import { Popover } from "bits-ui";
  import { Check, ChevronDown, Search } from "lucide-svelte";
  import { cn } from "../../lib/cn";

  export interface SelectOption {
    value: string;
    label: string;
  }

  interface Props {
    value: string;
    options: SelectOption[];
    placeholder?: string;
    ariaLabel?: string;
    onchange: (value: string) => void;
    class?: string;
  }

  let {
    value,
    options,
    placeholder = "Select...",
    ariaLabel = "Select option",
    onchange,
    class: className = "",
  }: Props = $props();

  let open = $state(false);
  let query = $state("");

  const activeLabel = $derived(
    options.find((o) => o.value === value)?.label ?? (value || placeholder),
  );
  const filteredOptions = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q),
    );
  });

  function selectOption(next: string) {
    onchange(next);
    open = false;
    query = "";
  }
</script>

<Popover.Root bind:open>
  <Popover.Trigger
    aria-label={ariaLabel}
    class={cn(
      "inline-flex h-8.5 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-rule bg-surface px-3 text-left font-code text-xs text-ink shadow-[var(--shadow-control)] transition-[background-color,border-color] duration-110 hover:border-rule-strong hover:bg-raised/70",
      className,
    )}
  >
    <span class="truncate">{activeLabel}</span>
    <ChevronDown class="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} />
  </Popover.Trigger>
  <Popover.Portal>
    <Popover.Content
      sideOffset={6}
      align="start"
      class="taku-overlay-anim z-50 w-[232px] overflow-hidden rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay p-1.5 text-ink shadow-[var(--shadow-overlay)]"
    >
      {#if options.length > 6}
        <div class="relative mb-1.5">
          <Search
            class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            strokeWidth={1.75}
          />
          <input
            type="search"
            bind:value={query}
            placeholder="Filter..."
            class="h-7.5 w-full rounded-[var(--radius-control)] border border-rule bg-sunken pl-8 pr-2 text-xs text-ink placeholder:text-muted/75"
          />
        </div>
      {/if}
      <div class="max-h-60 overflow-y-auto">
        {#if filteredOptions.length === 0}
          <div class="px-2.5 py-3 text-center text-xs text-muted">No matches</div>
        {:else}
          {#each filteredOptions as opt (opt.value || "__empty")}
            <button
              type="button"
              onclick={() => selectOption(opt.value)}
              class={cn(
                "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left text-xs transition-colors duration-100",
                opt.value === value
                  ? "bg-accent-soft font-medium text-accent-ink"
                  : "text-ink-2 hover:bg-raised hover:text-ink",
              )}
            >
              <span class="truncate">{opt.label}</span>
              {#if opt.value === value}
                <Check class="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              {/if}
            </button>
          {/each}
        {/if}
      </div>
    </Popover.Content>
  </Popover.Portal>
</Popover.Root>
