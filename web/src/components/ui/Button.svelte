<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { cn } from "../../lib/cn";

  interface Props extends HTMLButtonAttributes {
    variant?: "default" | "primary" | "ghost" | "accent";
    size?: "sm" | "md";
    children: Snippet;
  }

  let {
    variant = "default",
    size = "md",
    class: className = "",
    type = "button",
    children,
    ...rest
  }: Props = $props();

  const variantClasses: Record<NonNullable<Props["variant"]>, string> = {
    default:
      "border hairline bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-raised)]",
    primary:
      "border border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)] hover:opacity-90",
    ghost:
      "border border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink)]",
    accent:
      "border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90",
  };

  const sizeClasses: Record<NonNullable<Props["size"]>, string> = {
    sm: "px-2.5 py-1 text-xs",
    md: "px-3.5 py-1.5 text-xs",
  };
</script>

<button
  {type}
  class={cn(
    "inline-flex items-center justify-center gap-1.5 rounded-sm font-medium transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50",
    variantClasses[variant],
    sizeClasses[size],
    className,
  )}
  {...rest}
>
  {@render children()}
</button>
