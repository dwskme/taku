# Taku (卓) — Architecture Decision Records (ADRs)

## ADR-001: Engine + Private Vault Split
- **Decision:** Keep Taku's OSS engine (`samirkc-studio`) separate from personal content, tasks, and media in `~/StudioVault`.
- **Why:** Safe to open-source Taku without git-history scrubbing; vault opens natively in Obsidian anytime.
- **Revisit if:** None — hard boundary.

## ADR-002: Hybrid Storage (Markdown + YAML + SQLite FTS5)
- **Decision:** Markdown + YAML files are source of truth; SQLite (WAL + FTS5) is a rebuildable index.
- **Why:** Zero lock-in, git-friendly diffs, sub-millisecond local search.
- **Revisit if:** Vault exceeds 100k documents and rebuild time becomes noticeable.

## ADR-003: Solid 2.0 via Bun + Vite 8 (Not `Bun.build()`)
- **Decision:** Use Solid 2.0 (`solid-js@2.0.6`, `@solidjs/web@2.0.6`, `@solidjs/vite-plugin@3.0.1`, `@kobalte/core@2.2.0`, Tailwind CSS v4, CodeMirror 6) built with `bunx --bun vite` on **Vite 8.4.6**.
- **Verified Ecosystem Notes:** `@tanstack/solid-router@1.171.1` and `lucide-solid@1.96.0` still target Solid 1.x (`solid-js ^1.9.10`, `splitProps`, `solid-js/web`). Phase 1 uses a 20-line native Solid 2.0 History API router (`web/src/lib/router.ts`) and inline SVG `Icon.tsx` to stay zero-conflict and build in ~114 ms.
- **Why:** `Bun.build()` does not run Solid 2.0's OXC JSX transform natively. Solid 2.0 gives first-class async graphs and zero VDOM overhead.
- **Revisit if:** Bun ships native Solid 2.0 compiler support, or `@tanstack/solid-router` / `lucide-solid` ship native Solid 2.0 releases.

## ADR-004: Swiss Editorial Atelier UI vs. `brand-kit.json` Exports
- **Decision:** Taku's UI uses `Newsreader` + `Geist Sans` + `IBM Plex Mono` (Alabaster `#f7f5f0` / Obsidian `#121110` / terracotta `#b85334`). Exported `samirkc.dev` assets continue reading `brand-kit.json` dynamically.
- **Why:** Calm, non-SaaS editorial studio aesthetic without duplicating site brand tokens.

## ADR-005: Blood Backend Behind Phase 1 Go/No-Go Spike
- **Decision:** Test `anomalyco/blood` (`v0.0.26`) with 4 concrete probes (HTTP, `bsqlite` FTS5, stdio MCP, Blood→WASM) before writing full backend code.
- **Why:** Blood is early pre-alpha with no backward-compatibility guarantee before 1.0.
- **Reversal trigger:** If any gate fails or requires compiling LLVM from source, implement the backend & WASM crate in **Rust** (`Axum` + `rusqlite` + `wasm-bindgen`) behind the identical contracts in `docs/ARCHITECTURE.md`.

## ADR-006: Hub Adapters Over Duplication
- **Decision:** Read-only local adapters for Kiroku (`~/.kiroku/library.db`), Apple Reminders (`osascript`), and optional Kept.
- **Why:** Existing tools already own watch history and reminders; Taku aggregates without syncing duplicates.

## ADR-007: Lightweight CLI Toolbelt Over Heavy Docker Stacks
- **Decision:** Standardize on optional native binaries/MLX CLIs (`qmd`, `Takumi`, `Typst`, `D2`, `Freeze`, `Cap`, `VHS`, `FFmpeg`, `Parakeet-MLX`, `Kokoro-82M`/`chatterbox-mlx`, `Dagu`) + webhook hook for optional `n8n`.
- **Why:** ~0 MB idle RAM on Apple M3 Pro (18 GB) vs. 1–5 GB idle for Dockerized Postgres/Redis stacks.

## ADR-008: Svelte 5 + `bits-ui` v2 + Hallmark Anti-AI-Slop Floor (Supersedes ADR-003)
- **Decision:** Migrate `web/` from Solid 2.0 to **Svelte 5** (`svelte@5.63.1` Runes, Vite 6, Tailwind CSS v4) with `bits-ui@2.24.4`, `svelte-sonner@1.2.3`, `@number-flow/svelte@0.4.2`, and `lucide-svelte@1.0.1`, enforcing the Hallmark Anti-AI-Slop Floor (`web/src/styles/app.css`).
- **Why:** Solid 2.0 lacked native ecosystem support for dialogs/drawers, command palettes, toasts, and icons without hand-rolling primitives. Svelte 5 provides zero-conflict first-party primitives (`bits-ui` v2, `svelte-sonner`, `NumberFlow`, `lucide-svelte`) while preserving 100% of pure TypeScript API/preview/Obsidian modules and unit tests.
- **Revisit if:** None — Svelte 5 + Hallmark Floor is the locked UI foundation for beta and 1.0.

## ADR-009: Bun Primary Backend, Experimental Blood Study Lane, Bidirectional Antigravity Pro & Browser-First Labs
- **Decision:** Adopt **Bun + Hono + `bun:sqlite` (WAL + FTS5) + `@modelcontextprotocol/sdk`** (`server/`) as the primary live backend starting in Phase 8. Relocate the existing Blood backend (`backend/`) to `experimental/blood/` during Phase 8 Issue #1, preserving it strictly for language study and usability experiments and excluding it from live builds and future stable releases.
- **Antigravity Pro (Zero API Key):** Connect bidirectionally using the user's cached Google AI Pro login:
  - **Taku UI → Antigravity:** `/api/ai/prompt` streaming SSE endpoint spawning `agy -p` headless CLI (no `GEMINI_API_KEY`).
  - **Antigravity IDE/App → Taku:** Stdio MCP server wired into `~/.gemini/config/mcp_config.json` exposing deterministic single-shot "zero-think" action tools and MCP Prompts/Playbooks.
- **Fast Autopilot Safety Policy:** All local vault, Library, Kanban, GitHub Issue, and diagram/media actions execute immediately. ONLY publishing to `samirkc.dev` is gated behind the Human Approval Queue (`pending_approvals`).
- **Browser-First Visual & Media Labs + 1-Click CLI Installer:** Default to zero-install browser/WASM tools (`mermaid`, `@xyflow/svelte`, `@excalidraw/excalidraw`, `satori` + `@resvg/resvg-wasm`, `jSquash`, `@vidstack/svelte`, `wavesurfer.js`, `asciinema-player`). Keep optional native CLIs (`d2`, `typst`, `takumi`, `freeze`, `vhs`, `qmd`, `vale`, `mlx-audio`, `Parakeet-MLX`, `ffmpeg`) installable via 1-click UI installer and `bun run setup:tools`.
- **Versioning & Release Status:** The `v0.7.5-beta` freeze was lifted by user approval for the **`v0.8.0-beta`** beta-test release after Phases 8–11 shipped and automated E2E/QA checks passed (31/31 HTTP E2E, 20 MCP tools, 0 QA regressions). Stable `1.0` packaging still waits on beta feedback and explicit approval.
- **Why:** Pre-alpha Blood (`v0.0.26`) lacks a package ecosystem for fast integration of streaming SSE, `kepano/defuddle`, `chokidar`, `gh` sync, and the official MCP SDK. Bun shares the existing `web/` toolchain (~20 MB idle RAM, zero Docker) and unlocks plug-and-play OSS velocity while keeping Blood intact for study.
- **Revisit if:** Blood reaches 1.0 with a mature package ecosystem, or the user explicitly approves unfreezing versions for a stable release.
