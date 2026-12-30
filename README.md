# Taku (卓)

Local-first personal engineering & creative studio — an independent atelier, engineering notebook, and personal digital archive backed by Obsidian Markdown and SQLite FTS5.

> Engine lives here (`samirkc-studio`). Personal content, tasks, and media stay separate in your Obsidian vault at `~/StudioVault` (auto-bootstrapped on startup).

## Stack (`v0.7.5-beta`)
- **Frontend (`web/`):** Svelte 5 (Runes) + Vite + Tailwind CSS v4 + `bits-ui` v2 + `svelte-sonner` + `@number-flow/svelte` + `lucide-svelte` + CodeMirror 6 (Hallmark Floor compliant).
- **Backend (`backend/`):** Blood `v0.0.26` local HTTP API (`127.0.0.1:4177`), file-backed `bsqlite` FTS5 search, Obsidian Markdown+YAML I/O, Human Approval Queue, Kiroku/Reminders adapters, and 9-tool stdio JSON-RPC 2.0 MCP server (`blood run -- mcp`).

## Quick Start

```bash
# 1. Install web dependencies
cd web && bun install && cd ..

# 2. Launch Blood API + Svelte 5 studio together (auto-creates ~/StudioVault)
bun run studio
```

Open `http://localhost:5173`, then click **Load Demo Workspace** on Desk (or press `⌘K` → *Load Demo Workspace*) to non-destructively seed sample projects, drafts, an architecture SVG, a storyboard + VHS `.tape`, and a pending approval.

## Verification & Publishing

```bash
# Live end-to-end smoke test (real TCP Blood server, 13 HTTP/CORS checks + stdio MCP handshake)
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
- [docs/PROJECT.md](docs/PROJECT.md) — product spec, 7 modules, OSS toolbelt, roadmap
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — vault schemas, SQLite FTS5, HTTP/MCP/WASM contracts
- [docs/DECISIONS.md](docs/DECISIONS.md) — ADRs and reversal triggers
- [taku.example.toml](taku.example.toml) — portable local configuration template
