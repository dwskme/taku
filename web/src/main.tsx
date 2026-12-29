import { render } from "@solidjs/web";
import { createSignal } from "solid-js";
import { MarkdownEditor } from "./components/MarkdownEditor";
import { Shell } from "./components/Shell";
import { lintLinkedIn, parseFrontmatter, splitXThread } from "./lib/preview";
import { pathname } from "./lib/router";
import "./styles/app.css";

const SAMPLE_DRAFT = `---
title: "Why Taku splits engine from Obsidian vault"
platform: "linkedin"
status: "draft"
project: "taku"
---

Most personal AI studios trap your notes inside a proprietary database.

Taku keeps every draft, project card, and daily note as plain Markdown + YAML in ~/StudioVault. SQLite FTS5 is just a rebuildable index.

Honest limit: you still approve every publish by hand. Zero ban risk, zero surprise posts.

How do you keep your drafts portable across tools?`;

function DeskPage() {
  return (
    <div class="space-y-10">
      <section class="border-b hairline pb-8">
        <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          01 · Desk
        </p>
        <h1 class="font-editorial mt-2 text-4xl font-normal tracking-tight">
          A quiet desk for engineering, writing, and local craft.
        </h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
          Plain Markdown + YAML in <span class="font-code">~/StudioVault</span>. Rebuildable SQLite
          FTS5 index. Agents draft over MCP; you approve every consequential action.
        </p>
      </section>

      <div class="grid gap-10 md:grid-cols-2">
        <section>
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Today · Max 3 Focus
          </h2>
          <ul class="mt-4 divide-y hairline border-t border-b hairline text-sm">
            <li class="py-3">Review Blood Go/No-Go spike report (`docs/BLOOD_SPIKE_REPORT.md`)</li>
            <li class="py-3">Draft first OSS launch post inside Studio</li>
            <li class="py-3">Connect shallow Project Radar scan to `~/Development`</li>
          </ul>
        </section>

        <section>
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Hub Adapters (Read-Only)
          </h2>
          <ul class="mt-4 divide-y hairline border-t border-b hairline text-sm">
            <li class="flex justify-between py-3">
              <span>Obsidian Vault</span>
              <span class="font-code text-xs" style={{ color: "var(--muted)" }}>
                ~/StudioVault
              </span>
            </li>
            <li class="flex justify-between py-3">
              <span>Kiroku Watchlist</span>
              <span class="font-code text-xs" style={{ color: "var(--muted)" }}>
                ~/.kiroku/library.db
              </span>
            </li>
            <li class="flex justify-between py-3">
              <span>Apple Reminders</span>
              <span class="font-code text-xs" style={{ color: "var(--muted)" }}>
                osascript bridge
              </span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}

function RadarPage() {
  const repos = [
    { name: "Kiroku", area: "Browser Extension", note: "Local-first media tracker + MCP" },
    { name: "Kept", area: "Knowledge Library", note: "Offline Ollama + MLX Whisper archive" },
    { name: "LumenFilm", area: "iOS / Color Science", note: "Physically based film looks" },
    { name: "Taku", area: "Studio Engine", note: "Solid 2.0 + Markdown + MCP" },
  ];
  return (
    <div class="space-y-8">
      <header class="border-b hairline pb-6">
        <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          02 · Project Radar
        </p>
        <h1 class="font-editorial mt-2 text-3xl font-normal">Shallow repository overview.</h1>
        <p class="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          Reads only README, manifest, recent commits, and tags — never full source trees.
        </p>
      </header>
      <div class="divide-y hairline border-t border-b hairline">
        {repos.map((repo) => (
          <div class="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between">
            <div>
              <span class="font-editorial text-xl">{repo.name}</span>
              <span class="ml-3 font-code text-xs" style={{ color: "var(--muted)" }}>
                {repo.area}
              </span>
            </div>
            <span class="text-sm" style={{ color: "var(--muted)" }}>
              {repo.note}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function StudioPage() {
  const [raw, setRaw] = createSignal(SAMPLE_DRAFT);
  const [platform, setPlatform] = createSignal<"linkedin" | "x" | "reddit">("linkedin");

  const parsed = () => parseFrontmatter(raw());
  const liLint = () => lintLinkedIn(parsed().body);
  const xThread = () => splitXThread(parsed().body);

  return (
    <div class="space-y-6">
      <header class="flex flex-wrap items-end justify-between gap-4 border-b hairline pb-5">
        <div>
          <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            03 · Content Studio
          </p>
          <h1 class="font-editorial mt-2 text-3xl font-normal">Draft &amp; platform preview</h1>
        </div>
        <div
          class="flex gap-1 border hairline p-0.5 rounded-sm"
          style={{ background: "var(--surface)" }}
        >
          {(["linkedin", "x", "reddit"] as const).map((tab) => (
            <button
              type="button"
              onClick={() => setPlatform(tab)}
              class="px-3 py-1 font-code text-xs uppercase cursor-pointer rounded-sm transition-colors"
              style={{
                background: platform() === tab ? "var(--surface-raised)" : "transparent",
                color: platform() === tab ? "var(--ink)" : "var(--muted)",
              }}
            >
              {tab}
            </button>
          ))}
        </div>
      </header>

      <div class="grid gap-6 lg:grid-cols-2">
        <div
          class="flex flex-col rounded-sm border hairline overflow-hidden"
          style={{ background: "var(--surface)" }}
        >
          <div
            class="flex flex-wrap gap-3 border-b hairline px-4 py-2 font-code text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span>title: {String(parsed().frontmatter.title ?? "—")}</span>
            <span>status: {String(parsed().frontmatter.status ?? "draft")}</span>
            <span>project: {String(parsed().frontmatter.project ?? "—")}</span>
          </div>
          <div class="flex-1">
            <MarkdownEditor value={raw()} onChange={setRaw} />
          </div>
        </div>

        <div
          class="flex flex-col gap-4 rounded-sm border hairline p-6"
          style={{ background: "var(--surface)" }}
        >
          <div
            class="flex items-center justify-between font-code text-xs"
            style={{ color: "var(--muted)" }}
          >
            <span class="uppercase">{platform()} preview</span>
            <span>{liLint().chars} chars</span>
          </div>

          {platform() === "linkedin" && (
            <div class="space-y-3 text-sm leading-relaxed whitespace-pre-wrap">
              <p>{parsed().body.trim().slice(0, liLint().foldIndex)}</p>
              {liLint().overFold && (
                <div class="border-t border-dashed hairline pt-2">
                  <span class="font-code text-[11px]" style={{ color: "var(--accent)" }}>
                    … see more fold (210 chars)
                  </span>
                  <p class="mt-2" style={{ color: "var(--muted)" }}>
                    {parsed().body.trim().slice(liLint().foldIndex)}
                  </p>
                </div>
              )}
              {liLint().warnings.length > 0 && (
                <ul
                  class="border-t hairline pt-2 font-code text-[11px]"
                  style={{ color: "var(--accent)" }}
                >
                  {liLint().warnings.map((w) => (
                    <li>! {w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {platform() === "x" && (
            <ol class="space-y-3 text-sm leading-relaxed">
              {xThread().map((tweet, idx) => (
                <li class="border hairline rounded-sm p-3" style={{ background: "var(--bg)" }}>
                  <div class="mb-1 font-code text-[10px]" style={{ color: "var(--muted)" }}>
                    {idx + 1}/{xThread().length} · {tweet.length}/280
                  </div>
                  {tweet}
                </li>
              ))}
            </ol>
          )}

          {platform() === "reddit" && (
            <div class="space-y-2 text-sm leading-relaxed">
              <div class="font-medium text-base">
                {String(parsed().frontmatter.title ?? "Untitled Show-off")}
              </div>
              <p class="whitespace-pre-wrap" style={{ color: "var(--muted)" }}>
                {parsed().body.trim()}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SimpleModulePage(props: {
  code: string;
  title: string;
  subtitle: string;
  items: string[];
}) {
  return (
    <div class="space-y-8">
      <header class="border-b hairline pb-6">
        <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          {props.code}
        </p>
        <h1 class="font-editorial mt-2 text-3xl font-normal">{props.title}</h1>
        <p class="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          {props.subtitle}
        </p>
      </header>
      <ul class="divide-y hairline border-t border-b hairline text-sm">
        {props.items.map((item) => (
          <li class="py-3">{item}</li>
        ))}
      </ul>
    </div>
  );
}

function App() {
  const view = () => {
    switch (pathname()) {
      case "/radar":
        return <RadarPage />;
      case "/studio":
        return <StudioPage />;
      case "/library":
        return (
          <SimpleModulePage
            code="04 · Knowledge Library"
            title="Lightweight link & reference archive."
            subtitle="Stored as Markdown notes in ~/StudioVault/library/ and indexed via SQLite FTS5 + qmd."
            items={[
              "Preserve original URLs and track dead links",
              "Optional read-only bridge to Kept for saved social posts",
              "Zero bulk video downloads",
            ]}
          />
        );
      case "/visual":
        return (
          <SimpleModulePage
            code="05 · Visual Lab"
            title="Editorial graphics, diagrams & design decisions."
            subtitle="Powered by lightweight native CLIs — zero Chromium overhead."
            items={[
              "Takumi — Rust HTML/CSS → PNG/WebP/SVG cards",
              "Typst — multi-page LinkedIn PDF/PNG carousels",
              "D2 --sketch — hand-drawn architecture SVGs",
              "Charmbracelet Freeze — syntax-highlighted code snippets",
            ]}
          />
        );
      case "/media":
        return (
          <SimpleModulePage
            code="07 · Offline Media Lab"
            title="Repeatable 45–60s product showcase videos."
            subtitle="100% offline Apple Silicon pipeline (~0 MB idle RAM)."
            items={[
              "Capture: Cap (GUI demos) + Charmbracelet VHS (.tape CLI demos)",
              "Voiceover: Kokoro-82M (fast narration) / chatterbox-mlx (voice clone)",
              "Captions & QC: Parakeet-MLX (<500ms STT)",
              "Assembly: FFmpeg + Dagu YAML workflow runner",
            ]}
          />
        );
      default:
        return <DeskPage />;
    }
  };

  return <Shell>{view()}</Shell>;
}

const root = document.getElementById("root");
if (root) {
  render(() => <App />, root);
}
