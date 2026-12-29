# Taku (卓) — Product Specification

> Local-first personal engineering & creative studio. An independent atelier, engineering notebook, and personal digital archive — never a generic SaaS KPI dashboard.

## 1. Vision & Non-Goals

**Vision:** One calm, fast, browser-based workspace backed by plain Markdown + YAML files in an Obsidian vault (`~/StudioVault`) and a rebuildable SQLite FTS5 index, driven by AI coding agents over MCP.

**Non-Goals:**
- No mandatory paid AI APIs or cloud accounts.
- No generic sales KPI cards, streak trackers, or forced Kanban boards.
- No heavy background Docker stacks (Postgres/Redis) required for daily use.
- No auto-posting bots that risk social-account bans.

## 2. Core Modules (7)

| # | Module | Purpose |
| :--- | :--- | :--- |
| 01 | **Desk (Studio Dashboard)** | Daily focus (max 3), quick capture, recent docs, background jobs, pending approvals, Kiroku unwind strip. |
| 02 | **Project Radar** | Shallow local scan of `~/Development/*` (README, manifest, recent commits, tags). Zero heavy repo context inside Taku. |
| 03 | **Content Studio** | LinkedIn, X, Reddit, and `samirkc.dev` MDX drafts; CodeMirror 6 + YAML header; live platform previews; 1-click bundle & publish. |
| 04 | **Knowledge Library** | Lightweight Markdown link/reference notes with tags, collections, FTS5 search, dead-link tracking. No bulk video downloads. |
| 05 | **Visual Lab** | Moodboards, brand assets, SVG/diagram generation, design decision records (`decisions/`), linked to projects & posts. |
| 06 | **Automation & MCP** | Stdio JSON-RPC 2.0 MCP server, vault watcher, shallow git radar jobs, Human Approval Queue, optional Dagu/n8n webhooks. |
| 07 | **Offline Media Lab** | 45–60s product demo pipeline on Apple Silicon (18 GB): storyboard, capture, voiceover, captions, FFmpeg assembly. |

## 3. Hub Adapters (Read-Only External Bridges)

- **Obsidian Vault:** `~/StudioVault` — direct Markdown + YAML source of truth.
- **Kiroku:** `~/.kiroku/library.db` — read-only SQLite reader for active watching/reading status.
- **Apple Reminders:** macOS `osascript` bridge for due-today tasks (gracefully disabled if denied).
- **Kept:** optional read-only bridge to avoid duplicating saved-link archives.

## 4. 2026 Lightweight OSS Toolbelt (Optional CLIs, ~0 MB Idle)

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
6. **Phase 5 — MCP & Approval Queue:** 14-tool stdio MCP server + Human Approval Queue + Kiroku/Reminders adapters.
7. **Phase 6–7 — Visual & Media Labs:** `Takumi`/`Typst`/`D2`/`Freeze` runners + `Cap`/`VHS`/`Parakeet-MLX`/`Kokoro-82M`/`FFmpeg` pipeline + Dagu DAG templates.
