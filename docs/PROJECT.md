# Taku (卓) — Product Specification

> Local-first personal engineering & creative studio. An independent atelier, engineering notebook, and personal digital archive — never a generic SaaS KPI dashboard.

## 1. Vision & Non-Goals

**Vision:** One calm, fast, browser-based workspace backed by plain Markdown + YAML files in an Obsidian vault (`~/StudioVault`) and a rebuildable SQLite FTS5 index, driven by AI coding agents over MCP.

**Non-Goals:**
- No mandatory paid AI APIs or cloud accounts (uses cached Google AI Pro login via `agy -p` + local MCP).
- No generic sales KPI cards or bloated SaaS dashboards.
- No heavy background Docker stacks (Postgres/Redis) required for daily use.
- No auto-posting bots that risk social-account bans.

> **Version & Release Policy:** Frozen at `v0.7.5-beta` with no packages, tags, or release artifacts until Phases 8–11 usability milestones ship and stable release is explicitly approved.

## 2. Core Modules (7)

| # | Module | Purpose |
| :--- | :--- | :--- |
| 01 | **Desk (Studio Dashboard)** | Daily focus (max 3), quick capture, recent docs, background jobs, pending approvals, Kiroku unwind strip. |
| 02 | **Project Radar** | Shallow local scan of `~/Development/*` (README, manifest, recent commits, tags), GitHub Issues + 2-way Kanban board sync, git diff viewer, and quick terminal drawer. Zero heavy repo context inside Taku. |
| 03 | **Content Studio** | Dual-mode editor (`Tsuzat/Edra` + raw CodeMirror 6 toggle) in `paneforge` split panes; unlimited custom YAML templates/channels; live previews; `Vale` prose lint; 1-click bundle & publish. |
| 04 | **Knowledge Library** | Browse/edit/delete Markdown notes, `kepano/defuddle` web clipper, `markitdown` ingest, `@embedpdf/viewer-svelte` PDF reader, `tesseract.js` OCR, RSS inbox, FTS5 + `qmd` search. |
| 05 | **Visual Lab** | Browser-first `mermaid`, `@xyflow/svelte` canvas, Excalidraw whiteboard, `satori`+`resvg-wasm` OG cards, `jSquash` compression, plus optional `D2`/`Typst`/`Takumi`/`Freeze` CLIs. |
| 06 | **Automation & MCP** | Official `@modelcontextprotocol/sdk` stdio server, bidirectional `agy -p` SSE bridge (Pro plan, zero API key), Fast Autopilot (local/GH immediate; Approval Queue strictly for `samirkc.dev` publishes), `chokidar` live vault watcher, optional Dagu/n8n webhooks. |
| 07 | **Offline Media Lab** | Flexible drag-reorder storyboard beats, `@vidstack/svelte` player, `wavesurfer.js` audio scrubber, `asciinema-player` terminal casts, plus optional `Cap`/`VHS`/`Parakeet-MLX`/`Kokoro-82M`/`FFmpeg` pipeline. |

## 3. Hub Adapters (Read-Only External Bridges)

- **Obsidian Vault:** `~/StudioVault` — direct Markdown + YAML source of truth.
- **Kiroku:** `~/.kiroku/library.db` — read-only SQLite reader for active watching/reading status.
- **Apple Reminders:** macOS `osascript` bridge for due-today tasks (gracefully disabled if denied).
- **Kept:** optional read-only bridge to avoid duplicating saved-link archives.

## 4. Browser-First OSS Stack & Optional CLI Toolbelt (~0 MB Idle)

### Browser-Native / Plug-and-Play (Zero Extra Installs)
| Job | Package | Why |
| :--- | :--- | :--- |
| Dual-mode Editor & Panes | **`Tsuzat/Edra`**, **`CodeMirror 6`**, **`paneforge`** | Notion-like `/` blocks + raw Markdown toggle + resizable split panes. |
| Streaming AI & Diffs | **`@humanspeak/svelte-markdown`**, **`@humanspeak/svelte-diff`** | Smooth `agy -p` SSE streaming + optional inline edit diffs. |
| Kanban & DnD | **`@thisux/sveltednd`** | Native Svelte 5 Kanban board & reorderable storyboard beats. |
| Diagrams & Whiteboards | **`mermaid`**, **`@xyflow/svelte`**, **`@excalidraw/excalidraw`** | Live diagrams, infinite moodboard canvas, sketch whiteboard. |
| OG Cards & Media | **`satori` + `@resvg/resvg-wasm`**, **`jSquash`**, **`@vidstack/svelte`**, **`wavesurfer.js`**, **`asciinema-player`** | Zero-Chromium social cards, WASM image compression, video/audio/cast players. |
| Clipping, PDF & OCR | **`kepano/defuddle`**, **`@embedpdf/viewer-svelte`**, **`tesseract.js`** | Clean web-to-MD clipping, private PDF viewer, local screenshot OCR. |
| Navigation & Tables | **`svelte-command-palette` v2**, **`@svar/calendar`**, **`@tanstack/svelte-table`**, **`layerchart`**, **`runed`** | Fuzzy `⌘K`, editorial calendar, fast tables, calm charts, hotkeys. |

### Optional Native CLIs (1-Click Installer in Settings / `bun run setup:tools`)

| Job | Tool | Why |
| :--- | :--- | :--- |
| Hybrid Vault Search + MCP | **`tobi/qmd`** | Local BM25 + vectors + reranker + native MCP over `~/StudioVault`. |
| Social / OG Cards | **`Takumi`** | Rust HTML/CSS → PNG/WebP/SVG/PDF; zero Chromium. |
| LinkedIn Carousels | **`Typst`** | `.typ` templates → crisp multi-page PDF/PNG slides. |
| Architecture Diagrams | **`D2`** | Text → SVG with `--sketch` hand-drawn mode. |
| Code Snippets | **`Charmbracelet Freeze`** | Syntax-highlighted SVG/PNG cards. |
| Terminal Video Demos | **`Charmbracelet VHS`** | Scripted `.tape` → MP4/GIF/WebM. |
| GUI Demo Recording | **`Cap`** | Local Studio mode macOS recorder. |
| Video Assembly | **`FFmpeg`** | Stitch capture, voice, captions, intro/outro cards. |
| Offline STT / Captions | **`Parakeet-MLX`** | Sub-500ms English transcription on Apple Silicon. |
| Offline TTS / Clone | **`Kokoro-82M`** / **`chatterbox-mlx`** | Fast narration + optional own-voice cloning via MLX. |
| Local Workflow DAGs | **`Dagu`** | Single Go binary + SQLite + YAML DAGs (`<30 MB` RAM). |
| External Webhooks | **`n8n`** (optional) | Webhook endpoint only; never required to run locally. |

## 5. Development Phases

1. **Phase 0 — Foundation:** Global `i-have-adhd` + 6 Taku skills, SDE docs, `taku.example.toml`, `~/StudioVault`.
2. **Phase 1 — Blood Gate + Solid 2.0 Shell:** 4-test Blood Go/No-Go spike + Solid 2.0 Swiss Editorial Atelier UI (`web/`).
3. **Phase 2 — Core Vertical Slice:** Create, edit, and FTS5-search project & content records via API + Vault watcher.
4. **Phase 3 — Project Radar:** Shallow `~/Development/*` scanner + commit/tag content sparks.
5. **Phase 4 — Content Studio:** Live platform previews, `samirkc.dev` MDX publish, 1-click social bundle export.
6. **Phase 5 — MCP & Approval Queue:** Stdio MCP server + Human Approval Queue + Kiroku/Reminders adapters.
7. **Phase 6–7 — Visual & Media Labs:** Svelte 5 + Hallmark Floor UI (`ADR-008`), live SVG/diagram workbench, Decisions drawer, 4-beat storyboard + VHS `.tape` gallery (`v0.7.5-beta` baseline).
8. **Phase 8 — Core Engine & Antigravity Pro (GH Milestone):** Bun + Hono + `bun:sqlite` + `@modelcontextprotocol/sdk` backend (`server/`), move Blood to `experimental/blood/`, streaming `agy -p` SSE bridge, zero-think MCP tools + prompts, core CRUD, live `chokidar` watch, `taku.toml` Settings UI, 1-click CLI installer.
9. **Phase 9 — Flexible Studio & Library (GH Milestone):** Dual-mode `Edra` + CodeMirror 6 editor with `paneforge`, unlimited custom YAML templates + `Vale` linter, `defuddle` web clipper, `markitdown` ingest, RSS inbox, PDF viewer + OCR, `svelte-command-palette` v2, editorial calendar.
10. **Phase 10 — GH Issues, Kanban & Radar (GH Milestone):** 2-way `gh` Issues & Projects v2 sync, in-app DnD Kanban (`@thisux/sveltednd` + Obsidian `board.md`), Radar git diff viewer (`@git-diff-view/svelte`), embedded terminal (`xterm.js` / `lazygit`), virtualized tables & pulse charts.
11. **Phase 11 — Browser-First Visual & Media (GH Milestone):** Zero-install `mermaid`, `@xyflow/svelte`, Excalidraw, `satori`+`resvg-wasm` OG cards, `jSquash`, color picker, flexible storyboard beats, `@vidstack/svelte`, `wavesurfer.js`, `asciinema-player`.
12. **Phase 12 — Stabilization & Release Gate (GH Milestone):** E2E usability verification across all modules. Version stays frozen at `v0.7.5-beta` with no packages/tags/releases until explicit user approval.
