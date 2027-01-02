<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { cn } from "../../lib/cn";

  interface Props extends HTMLButtonAttributes {
    variant?: "default" | "primary" | "accent" | "ghost" | "danger";
    size?: "sm" | "md";
    loading?: boolean;
    children: Snippet;
  }

  let {
    variant = "default",
    size = "md",
    loading = false,
    disabled = false,
    class: className = "",
    type = "button",
    children,
    ...rest
  }: Props = $props();

  const variantClasses: Record<NonNullable<Props["variant"]>, string> = {
    default:
      "border border-rule-strong/80 bg-surface text-ink shadow-[var(--shadow-control)] hover:bg-raised hover:border-rule-strong",
    primary:
      "border border-ink bg-ink text-canvas shadow-[var(--shadow-control)] hover:opacity-90",
    accent:
      "border border-accent bg-accent text-accent-on shadow-[var(--shadow-accent)] hover:bg-accent-hover hover:border-accent-hover",
    ghost:
      "border border-transparent bg-transparent text-muted hover:bg-raised/80 hover:text-ink",
    danger:
      "border border-danger/30 bg-danger-soft text-danger hover:bg-danger hover:text-accent-on hover:border-danger",
  };

  const sizeClasses: Record<NonNullable<Props["size"]>, string> = {
    sm: "h-7 px-2.5 text-xs gap-1.5",
    md: "h-8.5 px-3.5 text-[13px] gap-2",
  };
</script>

<button
  {type}
  disabled={disabled || loading}
  aria-busy={loading || undefined}
  class={cn(
    "inline-flex shrink-0 items-center justify-center rounded-[var(--radius-control)] font-medium cursor-pointer select-none",
    "transition-[background-color,border-color,color,transform,opacity] duration-110 ease-out",
    "active:scale-[0.98] active:translate-y-[0.5px]",
    "disabled:pointer-events-none disabled:opacity-45 disabled:cursor-not-allowed",
    loading && "opacity-85",
    variantClasses[variant],
    sizeClasses[size],
    className,
  )}
  {...rest}
>
  {@render children()}
</button>
