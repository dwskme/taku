# Taku (卓) — Memory Log

Last updated: 2026-12-29

## Locked Decisions
- **Name & Split:** Engine is **Taku (卓)** (`taku` CLI) in `samirkc-studio`; private Obsidian vault at `~/StudioVault` (`content/`, `projects/`, `daily/`, `library/`, `decisions/`, `media/`).
- **Frontend:** Solid 2.0 (`solid-js@2.0.6`, `@solidjs/web@2.0.6`, `@solidjs/vite-plugin@3.0.1`, `@kobalte/core@2.2.0`, Tailwind CSS v4, CodeMirror 6 + YAML bar, Biome) built with **Bun + Vite 8.4.6** (`bunx --bun vite`, 114ms build). Uses tiny native `router.ts` + inline `Icon.tsx` because `@tanstack/solid-router@1.171.1` and `lucide-solid@1.96.0` still target Solid 1.x.
- **Solid 2.0 API Notes:** `onMount` removed (use `ref={fn}`), `createEffect(compute, effectFn)` takes 2 args, JSX import source is `@solidjs/web`.
- **Theme:** Swiss Editorial Atelier — `Newsreader` + `Geist Sans` + `IBM Plex Mono`; Alabaster `#f7f5f0` / ink `#1a1917` / terracotta `#b85334`; Obsidian dark mode `[data-theme="obsidian"]`. Exports for `samirkc.dev` always read `brand-kit.json`.
- **Backend & WASM:** Blood (`anomalyco/blood` v0.0.26) gated by Phase 1 4-test Go/No-Go spike (HTTP, `bsqlite` FTS5, stdio MCP, Blood→WASM). Fallback: Rust (`Axum` + `rusqlite` + `wasm-bindgen`) behind identical HTTP/MCP/Vault contracts.
- **Hub Adapters (read-only):** Kiroku (`~/.kiroku/library.db`), Apple Reminders (`osascript`), Kept (optional), `~/Development/*` shallow git radar.
- **Safety Gate:** Human Approval Queue (`pending_approvals`) required for all MCP publishes and destructive deletes.
- **No Docker / Heavy Runtime:** Zero mandatory Postgres/Redis/paid AI APIs. Agents (AGY/Claude Code) drive generation over MCP.

## 2026 Lightweight OSS Toolbelt (optional CLIs, ~0 MB idle)
- **Search:** `tobi/qmd` (BM25 + local vectors + MCP) + SQLite FTS5
- **Visuals:** `Takumi` (Rust HTML/CSS→PNG/SVG), `Typst` (LinkedIn PDF/PNG carousels), `D2 --sketch` (diagrams), `Freeze` (code cards)
- **Video & Voice:** `Cap` (GUI recorder), `VHS` (`.tape` CLI demos), `FFmpeg`, `Parakeet-MLX` (sub-500ms STT), `Kokoro-82M` / `chatterbox-mlx` (TTS/clone)
- **Automation:** `Dagu` (single Go binary, YAML DAGs, `<30 MB` RAM) + optional `n8n` webhook endpoints

## Current Phase
- Phase 0 (Skills, Docs, Vault) + Phase 1 (Blood Spike + Solid 2.0 Editorial Shell) **complete**.
- **Blood Spike Verdict:** **CONDITIONAL GO** (`blood 0.0.26`, 4/4 native gates PASS using `http`, `bsqlite` FTS5 on file DB, `mcp` dual-era; `wasm32-unknown` needs `brew install lld` for `wasm-ld`). Keep Rust fallback contract.

## Open / Next
- Install `lld` (`brew install lld`) if compiling Blood → WASM, then start Phase 2 vertical slice (projects CRUD + SQLite FTS5 index + vault watcher).
