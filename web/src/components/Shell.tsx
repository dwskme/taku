import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, onCleanup } from "solid-js";
import { type HealthData, fetchHealth } from "../lib/api";
import { obsidianUrl } from "../lib/obsidian";
import { navigate, pathname } from "../lib/router";
import { theme, toggleTheme } from "../lib/theme";
import { Icon, type IconName } from "./Icon";

const NAV_ITEMS: ReadonlyArray<{ to: string; label: string; icon: IconName }> = [
  { to: "/", label: "Desk", icon: "compass" },
  { to: "/radar", label: "Radar", icon: "terminal" },
  { to: "/studio", label: "Studio", icon: "pen" },
  { to: "/library", label: "Library", icon: "book" },
  { to: "/visual", label: "Visual", icon: "layers" },
  { to: "/media", label: "Media", icon: "film" },
];

export function Shell(props: { children: JSX.Element }) {
  const [health, setHealth] = createSignal<HealthData | null>(null);

  createEffect(
    () => true,
    () => {
      let active = true;
      void fetchHealth().then((res) => {
        if (active && res.ok) {
          setHealth(res.data);
        }
      });
      onCleanup(() => {
        active = false;
      });
    },
  );

  const pendingApprovals = () => health()?.pending_approvals ?? 0;
  const statusLabel = () => {
    const h = health();
    return h ? `online: ${h.engine}` : "offline: local preview";
  };

  return (
    <div class="flex min-h-screen w-full" style={{ background: "var(--bg)", color: "var(--ink)" }}>
      <aside
        class="sticky top-0 flex h-screen w-52 shrink-0 flex-col border-r hairline px-5 py-7"
        style={{ background: "var(--surface)" }}
      >
        <div class="mb-9">
          <div class="font-editorial text-2xl font-medium tracking-tight">Taku</div>
          <div class="font-code text-[11px] tracking-wide" style={{ color: "var(--muted)" }}>
            卓 · v0.6.0-beta
          </div>
        </div>

        <nav class="flex flex-1 flex-col gap-1" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const active = () => pathname() === item.to;
            return (
              <a
                href={item.to}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.to);
                }}
                class="flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm transition-colors"
                style={{
                  color: active() ? "var(--ink)" : "var(--muted)",
                  background: active() ? "var(--surface-raised)" : "transparent",
                  "font-weight": active() ? "500" : "400",
                }}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>

        <div class="border-t hairline pt-4 flex flex-col gap-2">
          <div
            class="flex items-center gap-2 font-code text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span style={{ color: "var(--accent)" }}>
              <Icon name="shield" size={13} />
            </span>
            <span>{pendingApprovals()} pending approvals</span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            class="flex items-center justify-between rounded-sm border hairline px-2.5 py-1.5 text-xs transition-colors cursor-pointer"
            style={{ color: "var(--ink)", background: "var(--bg)" }}
          >
            <span class="font-code">{theme() === "alabaster" ? "Alabaster" : "Obsidian"}</span>
            <Icon name={theme() === "alabaster" ? "moon" : "sun"} size={13} />
          </button>
        </div>
      </aside>

      <div class="flex min-w-0 flex-1 flex-col">
        <header
          class="flex h-12 shrink-0 items-center justify-between border-b hairline px-8"
          style={{ background: "var(--bg)" }}
        >
          <div class="flex items-center gap-4">
            <span class="font-code text-xs" style={{ color: "var(--muted)" }}>
              vault: ~/StudioVault · local-first
            </span>
            <a
              href={obsidianUrl()}
              class="font-code text-xs transition-colors hover:underline"
              style={{ color: "var(--accent)" }}
            >
              Open Vault in Obsidian ↗
            </a>
          </div>
          <span
            class="inline-flex items-center gap-2 font-code text-xs"
            style={{ color: health() ? "var(--ink)" : "var(--muted)" }}
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              style={{ background: health() ? "var(--accent)" : "var(--muted)" }}
              aria-hidden="true"
            />
            <span>{statusLabel()}</span>
          </span>
        </header>
        <main class="mx-auto w-full max-w-5xl flex-1 px-8 py-10">{props.children}</main>
      </div>
    </div>
  );
}
