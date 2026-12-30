<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "../../lib/cn";

  interface Props {
    class?: string;
    children: Snippet;
  }

  let { class: className = "", children }: Props = $props();
</script>

<kbd
  class={cn(
    "inline-flex items-center justify-center rounded-[4px] border border-rule border-b-rule-strong bg-sunken px-1.5 py-0.5 font-code text-[10px] leading-none text-muted tabular-nums",
    className,
  )}
>
  {@render children()}
</kbd>
