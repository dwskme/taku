# Taku (卓) — Product Specification

> Local-first personal engineering & creative studio. An independent atelier, engineering notebook, and personal digital archive — never a generic SaaS KPI dashboard.

## 1. Vision & Non-Goals

**Vision:** One calm, fast, browser-based workspace backed by plain Markdown + YAML files in an Obsidian vault (`~/StudioVault`) and a rebuildable SQLite FTS5 index, driven by AI coding agents over MCP.

**Non-Goals:**
- No mandatory paid AI APIs or cloud accounts (uses cached Google AI Pro login via `agy -p` + local MCP).
- No generic sales KPI cards or bloated SaaS dashboards.
- No heavy background Docker stacks (Postgres/Redis) required for daily use.
- No auto-posting bots that risk social-account bans.

> **Version & Release Policy:** Public beta **`v0.8.0-beta`** shipped after Phases 8–11 landed and automated E2E/QA verification passed. Issue #37 tracks the post-0.8 OSS launch-kit backlog before 1.0.

## 2. Rooms (8)

| # | Room | Route | Purpose |
| :--- | :--- | :--- | :--- |
| 01 | **Desk** | `/` | Daily focus, quick capture, autopilot prompt bar, pending approvals, Kiroku unwind strip. |
| 02 | **Project Radar** | `/radar` | Shallow local scan of `~/Development/*` (README, manifest, commits, tags), Git Diff viewer, table/list views, Weekly Digest drawer. |
| 03 | **Kanban Board** | `/board` | Local Markdown Kanban (`boards/tasks.md`) + 2-way `gh` Issues & Projects sync. |
| 04 | **Content Studio** | `/studio` | CodeMirror 6 editor in `paneforge` split panes, custom YAML templates, live previews, prose lint, editorial calendar, Mood/Style Humanizer kit. |
| 05 | **Knowledge Library** | `/library` | Browse/edit/delete Markdown notes, `defuddle` web clipper, RSS inbox, snippets, knowledge graph, PDF preview, FTS5 search. |
| 06 | **Visual Lab** | `/visual` | Custom SVG node canvas, bare `<canvas>` sketch pad, inline SVG editorial/code cards, ADRs, optional `d2` CLI render. |
| 07 | **Offline Media Lab** | `/media` | Waveform canvas, voice beats, GIF/Video storyboards, VHS `.tape` generation, vault media gallery, automation webhooks. |
| 08 | **Settings & Plugins** | `/settings` | 6-theme switcher, `taku.toml` editor, 1-click CLI installer, plugin catalog, 20-tool / 4-playbook MCP Inspector. |

## 3. Hub Adapters (Read-Only External Bridges)

- **Obsidian Vault:** `~/StudioVault` — direct Markdown + YAML source of truth.
- **Kiroku:** `~/.kiroku/library.db` — read-only SQLite reader for active watching/reading status.
- **Apple Reminders:** macOS `osascript` bridge for due-today tasks (gracefully disabled if denied).
- **Kept:** optional read-only bridge to avoid duplicating saved-link archives.

## 4. Capability Status Matrix (`v0.8.0-beta`) & Optional CLI Toolbelt

> Honest status legend: **Shipped** (live in `v0.8.0-beta`), **Custom Lite** (lightweight built-in substitute), **CLI-only** (optional external binary), **Planned** (tracked on GitHub issues).

| Capability / Package | Status | Reality in `v0.8.0-beta` |
| :--- | :---: | :--- |
| `CodeMirror 6` + `paneforge` | **Shipped** | Raw Markdown editor + resizable split panes in Studio. |
| `@humanspeak/svelte-markdown` | **Shipped** | Streaming AI responses and README rendering. |
| `kepano/defuddle` web clipper | **Shipped** | Live URL-to-Markdown clipping into `library/`. |
| `Tsuzat/Edra` WYSIWYG mode | **Planned** | Not installed; Studio uses CodeMirror 6 + toolbar. |
| `mermaid` live preview | **Planned** | Tracked in `#58`. |
| `@xyflow/svelte` node canvas | **Custom Lite** | Sequential SVG node layout (`#58`). |
| `@excalidraw/excalidraw` | **Custom Lite** | Bare `<canvas>` pen/eraser whiteboard (`#58`). |
| `satori` + `@resvg/resvg-wasm` | **Custom Lite** | Inline SVG social/code cards; PNG export via `takumi`/`resvg` planned (`#57`). |
| `jSquash` WASM compression | **Planned** | Tracked in `#57`. |
| `wavesurfer.js` / `@vidstack/svelte` / `asciinema-player` | **Custom Lite / Planned** | Static waveform canvas & `.tape` export; players tracked in `#59`. |
| `markitdown` / `tesseract.js` | **Planned** | Tracked in `#60`. |
| `tobi/qmd` hybrid search | **CLI-only** | Installable via toolbelt; UI toggle planned (`#60`). |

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
8. **Phase 8 — Core Engine & Antigravity Pro (Shipped):** Bun + Hono + `bun:sqlite` + `@modelcontextprotocol/sdk` backend (`server/`), Blood moved to `experimental/blood/`, streaming `agy -p` SSE bridge, 3-tier AI router, 20 zero-think MCP tools + 4 playbooks, live `chokidar` watch, `taku.toml` Settings UI, 1-click CLI installer.
9. **Phase 9 — Flexible Studio & Library (Shipped):** Dual-mode editor with `paneforge`, custom YAML templates + prose lint, web clipper, RSS inbox, snippets, knowledge graph, PDF preview, editorial calendar.
10. **Phase 10 — GH Issues, Kanban & Radar (Shipped):** 2-way `gh` Issues & Projects v2 sync, in-app DnD Kanban, Radar git diff viewer, table/list views, Weekly Digest, project workspaces.
11. **Phase 11 — Browser-First Visual & Media (Shipped):** Node Canvas, Sketch whiteboard, editorial/code cards, SVG save, waveform scrubber, voice beats, GIF/Video dual-mode storyboards, Live Queue, Mood/Style Humanizer kit, 6 themes.
12. **Phase 12 — Beta Test Release (`v0.8.0-beta`):** Live E2E (31/31 HTTP + 20 MCP tools + 4 playbooks), QA audit (0 regressions), and web checks passed. Issue #25 closed for `v0.8.0-beta`; Issue #37 tracks post-0.8 launch-kit features.
