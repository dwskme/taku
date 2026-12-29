# Taku (卓) — Studio Engine (`samirkc-studio`)

Local-first personal studio engine for projects, content drafting, knowledge notes, visuals, and offline media. Separate from your private Obsidian vault at `~/StudioVault`.

## Single Source of Truth (NEVER duplicate)
- **Site Brand, Palette, Writing Voice & MDX Schemas:** `/Users/dwskme/Development/web/samirkc.dev/src/data/brand-kit.json`
- **Site Identity & Page Copy:** `/Users/dwskme/Development/web/samirkc.dev/src/data/site-content.json`
- **Living Architecture State:** `.agents/memory.md`
- **Specs & Decisions:** `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`

## Active Cross-Session Discipline
- **ponytail (`full`):** smallest complete change; reuse stdlib/installed deps; verify non-trivial logic.
- **i-have-adhd:** lead with next action, numbered steps, cap lists at 5, zero filler, matter-of-fact errors.
- **token-efficient-ops:** query `qmd` / SQLite FTS5 / `codebase-memory` before reading files; use Context7 for library docs.
- **human-git:** atomic Conventional Commits.
- **humanizer:** active voice, zero AI-slop prose, zero fabricated metrics.
- **codebase-memory:** graph-first discovery over blind grep/glob.

## Context-Saving Boundary
- **NEVER bulk-read external repositories** in `~/Development/*` inside Taku sessions.
- Read only shallow metadata for Radar: `README.md`, `package.json`/`Cargo.toml`, recent `git log -n 10`, tags.

## Workspace Skills (`.agents/skills/`)
- `taku-context-guard` — token discipline, external-repo boundary, `.agents/memory.md` updates.
- `taku-linkedin-hype` — LinkedIn/X/Reddit/MDX storytelling with factual invariant + approval gate.
- `taku-visual-atelier` — Swiss Editorial UI vs. `brand-kit.json` exports (`Takumi`, `Typst`, `D2`, `Freeze`).
- `taku-daily-brief` — max-3 daily plan from Vault, Apple Reminders, Kiroku, and git pulse.
- `taku-demo-director` — offline video pipeline (`Cap`, `VHS`, `Kokoro-82M`/`chatterbox-mlx`, `Parakeet-MLX`, `FFmpeg`).
- `taku-backend-contract` — shared HTTP, MCP, SQLite FTS5, and WASM contracts (Blood <-> Rust fallback).

## Existing Publishing Rules
- Draft blog/project MDX in `drafts/` (or `~/StudioVault/content/blog/`), then run `bun run publish -- <draft-file>`.
