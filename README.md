# Taku (卓)

Local-first personal engineering & creative studio — an independent atelier, engineering notebook, and personal digital archive.

> Engine lives here (`samirkc-studio`). Personal content, tasks, and media stay separate in your Obsidian vault at `~/StudioVault`.

## Quick Start

```bash
# Existing draft & publishing helpers for samirkc.dev
bun run brand
bun run new -- project my-slug "Project Title"
bun run new -- article my-slug "Article Title"
bun run publish -- drafts/projects/my-slug.mdx

# Solid 2.0 Swiss Editorial Web UI (Bun + Vite)
cd web && bun install && bun run dev
```

## Documentation
- [docs/PROJECT.md](docs/PROJECT.md) — product spec, 7 modules, OSS toolbelt, roadmap
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — vault schemas, SQLite FTS5, HTTP/MCP/WASM contracts
- [docs/DECISIONS.md](docs/DECISIONS.md) — ADRs and reversal triggers
- [taku.example.toml](taku.example.toml) — local configuration template
