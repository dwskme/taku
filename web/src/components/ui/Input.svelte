<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";
  import { cn } from "../../lib/cn";

  interface Props extends HTMLInputAttributes {
    value?: string;
    surface?: "sunken" | "canvas" | "surface";
    error?: boolean;
  }

  let {
    value = $bindable(""),
    surface = "sunken",
    error = false,
    class: className = "",
    ...rest
  }: Props = $props();

  const surfaceClasses: Record<NonNullable<Props["surface"]>, string> = {
    sunken: "bg-sunken",
    canvas: "bg-canvas",
    surface: "bg-surface shadow-[var(--shadow-control)]",
  };
</script>

<input
  bind:value
  class={cn(
    "h-9 w-full rounded-[var(--radius-control)] border border-rule px-3 text-[13px] text-ink placeholder:text-muted/75",
    "transition-[background-color,border-color,color] duration-120 ease-out",
    "hover:border-rule-strong",
    "disabled:opacity-45 disabled:cursor-not-allowed",
    surfaceClasses[surface],
    error && "border-danger bg-danger-soft/30",
    className,
  )}
  {...rest}
/>
