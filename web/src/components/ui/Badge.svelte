<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "../../lib/cn";

  interface Props {
    variant?: "default" | "accent" | "muted";
    class?: string;
    children: Snippet;
  }

  let { variant = "default", class: className = "", children }: Props = $props();

  const styles: Record<NonNullable<Props["variant"]>, string> = {
    default: "border hairline bg-[var(--surface)] text-[var(--ink)]",
    accent: "border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]",
    muted: "border hairline bg-[var(--bg)] text-[var(--muted)]",
  };
</script>

<span
  class={cn(
    "inline-flex items-center rounded-sm px-2 py-0.5 font-code text-[11px] leading-tight",
    styles[variant],
    className,
  )}
>
  {@render children()}
</span>
