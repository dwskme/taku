# Taku (卓) — Memory Log

Last updated: 2026-12-30

## Locked Decisions
- **Name & Split:** Engine is **Taku (卓)** (`samirkc-studio`, public `dwskme/taku`); private Obsidian vault at `~/StudioVault` (private `dwskme/studio-vault`), auto-bootstrapped on backend startup.
- **Frontend (ADR-008):** **Svelte 5** (`svelte@5.63.1` Runes `$state`/`$derived`/`$effect`, Vite 6, Tailwind CSS v4, `bits-ui@2.24.4`, `svelte-sonner@1.2.3`, `@number-flow/svelte@0.4.2`, `lucide-svelte@1.0.1`, CodeMirror 6) enforcing the **Hallmark Anti-AI-Slop Floor** (token-only colours/fonts, zero tracked uppercase eyebrows, zero middle-dot meta strings, zero decorative dots, zero glued arrows, zero `transition: all`).
- **Theme:** Swiss Editorial Atelier — `Newsreader` + `Geist Sans` + `IBM Plex Mono`; Alabaster `#f7f5f0` / ink `#1a1917` / terracotta `#b85334`; Obsidian dark mode `[data-theme="obsidian"]`. Exports for `samirkc.dev` always read `brand-kit.json`.
- **Backend:** Blood (`anomalyco/blood` v0.0.26) in `backend/` — local HTTP API (`127.0.0.1:4177`, `TAKU_PORT` override), file-backed `bsqlite` FTS5 (`<vault>/.taku/index.db`, never `:memory:`), 9-tool stdio MCP server (`blood run -- mcp`), and non-destructive `POST /api/demo/seed`.
- **Hub Adapters (read-only):** Kiroku (`~/.kiroku/library.db` `media` table), Apple Reminders (`osascript` 2s timeout), shallow `~/Development/*` git radar.
- **Safety Gate:** Human Approval Queue (`pending_approvals`) required for all site publishes (HTTP & MCP); never writes to `samirkc.dev` silently.
- **No Docker / Heavy Runtime:** Zero mandatory Postgres/Redis/paid AI APIs.

## Current State (`v0.7.5-beta`)
- All 7 modules shipped and verified end-to-end: Desk, Project Radar, Content Studio (LinkedIn/X/Reddit/Blog cards), Knowledge Library (FTS5), Visual Lab (live SVG/PNG preview canvas + Decisions drawer), Automation & MCP (9 tools + Approval Queue + Dagu/n8n webhooks), Offline Media Lab (4-beat storyboard + VHS `.tape` + playable gallery).
- **1-Command Launch:** `bun run studio` (`scripts/studio.ts`) boots Blood API + Svelte 5 Vite dev server together.
- **Verification:** `blood check` + `blood lint` + `blood test` (10/10), `bun run test:e2e` (live TCP 13/13 HTTP/CORS + stdio MCP handshake), `bun run web:check && bun run web:build` (`svelte-check` 0 errors, `biome` 0 errors, `bun test` 11/11).

## Open / Next
- Push `v0.6.0-beta`, `v0.7.0-beta`, and `v0.7.5-beta` tags to `origin` and publish GitHub pre-release when ready.
