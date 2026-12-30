# Taku (卓)

Local-first personal engineering & creative studio — an independent atelier, engineering notebook, and personal digital archive backed by Obsidian Markdown, SQLite FTS5, and bidirectional Antigravity Pro / MCP control.

> Engine lives here (`samirkc-studio`). Personal content, tasks, and media stay separate in your Obsidian vault at `~/StudioVault` (auto-bootstrapped on startup).

> **Version Freeze (`v0.7.5-beta`):** No minor/major version bumps, release tags, or packaged artifacts until substantial usability milestones ship and stable release is explicitly approved.

## Stack (`v0.7.5-beta`)
- **Frontend (`web/`):** Svelte 5 (Runes) + Vite + Tailwind CSS v4 + `bits-ui` v2 + `svelte-sonner` + `@number-flow/svelte` + `lucide-svelte` + CodeMirror 6 (Hallmark Floor compliant). *Planned Phase 9:* dual-mode `Tsuzat/Edra` block editor + raw CodeMirror 6 toggle inside `paneforge` resizable split panes.
- **Backend (Transitioning per ADR-009):** Moving primary live backend to **Bun + Hono + `bun:sqlite` (WAL + FTS5) + `@modelcontextprotocol/sdk`** (`server/`) for fast plug-and-play OSS integration (streaming `agy -p` SSE, `kepano/defuddle`, `chokidar` live watch, `gh` CLI sync).
- **Current Blood Backend (`backend/` → `experimental/blood/`):** Blood `v0.0.26` currently powers `bun run studio` until Phase 8 Issue #1 lands; it will be preserved under `experimental/blood/` for language study and usability testing and excluded from live builds.
- **Autonomy Policy (Fast Autopilot):** Local vault, Library, Kanban, GitHub Issue, and diagram/media actions execute immediately. Only publishing to `samirkc.dev` is gated behind the Human Approval Queue.

## Connect Antigravity (Pro Plan, Zero API Key)

Use your cached Google AI Pro login in both directions with zero API keys:

1. **Antigravity IDE / App → Taku (stdio MCP):** Register Taku's MCP server in `~/.gemini/config/mcp_config.json`:
   ```json
   {
     "mcpServers": {
       "taku": {
         "command": "bun",
         "args": ["run", "mcp"],
         "cwd": "~/path/to/taku"
       }
     }
   }
   ```
2. **Taku UI → Antigravity (`agy -p`, Phase 8):** Streams responses from your local `agy -p` headless CLI over SSE directly into Taku's editors and side panels.

## Quick Start

```bash
# 1. Install web dependencies
cd web && bun install && cd ..

# 2. Launch API + Svelte 5 studio together (auto-creates ~/StudioVault)
bun run studio
```

Open `http://localhost:5173`, then click **Load Demo Workspace** on Desk (or press `⌘K` → *Load Demo Workspace*) to non-destructively seed sample projects, drafts, an architecture SVG, a storyboard + VHS `.tape`, and a pending approval.

## Roadmap & Project Tracking

All upcoming work (Phases 8–12) is tracked on GitHub — no premature version bumps or release artifacts:
- **Issues & Milestones:** https://github.com/dwskme/taku/issues and https://github.com/dwskme/taku/milestones
- **Kanban Board (`Taku Roadmap`):** Managed via GitHub Projects v2 (`scripts/sync-gh-kanban.ts` syncs open issues).

## Verification & Publishing

```bash
# Live end-to-end smoke test (real TCP server, 13 HTTP/CORS checks + stdio MCP handshake)
bun run test:e2e

# Frontend typecheck, lint, unit tests, and production build
bun run web:check && bun run web:build

# Existing draft & publishing helpers for samirkc.dev
bun run brand
bun run new -- project my-slug "Project Title"
bun run new -- article my-slug "Article Title"
bun run publish -- drafts/projects/my-slug.mdx
```

## Documentation
- [docs/PROJECT.md](docs/PROJECT.md) — product spec, modules, browser-first & CLI toolbelt, Phases 0–12 roadmap
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — vault schemas, SQLite FTS5, Bun/Hono/MCP & Antigravity Pro contracts
- [docs/DECISIONS.md](docs/DECISIONS.md) — ADRs (including ADR-009) and reversal triggers
- [taku.example.toml](taku.example.toml) — portable local configuration template
