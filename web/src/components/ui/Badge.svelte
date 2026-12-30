<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "../../lib/cn";

  interface Props {
    variant?: "default" | "muted" | "accent" | "ok" | "warn" | "danger";
    class?: string;
    children: Snippet;
  }

  let { variant = "default", class: className = "", children }: Props = $props();

  const styles: Record<NonNullable<Props["variant"]>, string> = {
    default: "bg-raised text-ink-2 border border-rule",
    muted: "bg-sunken text-muted border border-transparent",
    accent: "bg-accent-soft text-accent-ink border border-transparent",
    ok: "bg-ok-soft text-ok border border-transparent",
    warn: "bg-warn-soft text-warn border border-transparent",
    danger: "bg-danger-soft text-danger border border-transparent",
  };
</script>

<span
  class={cn(
    "inline-flex shrink-0 items-center rounded-[4px] px-1.5 py-0.5 font-code text-[11px] leading-tight tabular-nums",
    styles[variant],
    className,
  )}
>
  {@render children()}
</span>
