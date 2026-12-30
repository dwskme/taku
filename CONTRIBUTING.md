# Contributing to Taku

Thanks for your interest in contributing to Taku! Taku is a local-first personal engineering & creative studio built with **Bun + Hono + SQLite FTS5** (`server/`) and **Svelte 5 + Vite + Tailwind CSS v4** (`web/`).

## Prerequisites

- [Bun](https://bun.sh) v1.2+
- Git

Optional local CLI tools (for diagrams, typography, and terminal capture): `d2`, `typst`, `freeze`, `vhs`, `ffmpeg`. Taku runs without them and degrades gracefully.

## Local Setup

```bash
git clone https://github.com/dwskme/taku.git
cd taku

# Install dependencies
bun install
bun install --cwd server
bun install --cwd web

# Copy portable config template (taku.toml is gitignored)
cp taku.example.toml taku.toml

# Start API server + Svelte 5 studio together (auto-creates ~/StudioVault)
bun run studio
```

Open `http://localhost:5173`.

## Verification Before Opening a PR

Run the full local checks before submitting:

```bash
bun run --cwd server typecheck
bun run test:e2e
bun run web:check
bun run web:build
```

## Commit Style (Conventional Commits)

Keep commits small, atomic, and scoped to one logical change:

- `feat(server): ...` — backend routes, SQLite schema, MCP tools, or adapters
- `feat(web): ...` — Svelte 5 UI components, pages, or client state
- `fix(scope): ...` — bug fixes
- `docs: ...` — architecture, specs, or README updates
- `chore(oss): ...` — CI, community docs, or tooling

Subject lines should be imperative, plain English, <= 72 characters, with no trailing period.

## Design & Architecture Guidelines

- UI changes should follow [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md).
- Backend and MCP contracts are documented in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DECISIONS.md](docs/DECISIONS.md).
- Do not commit personal machine paths (`/Users/...`), `.env` files, `taku.toml`, or local `.db` state.

## Pull Request Process

1. Check [open issues](https://github.com/dwskme/taku/issues) or open one first for larger changes.
2. Create a topic branch from `main`.
3. Keep PRs focused and include verification output in the PR description.
4. Follow the [Code of Conduct](CODE_OF_CONDUCT.md).
