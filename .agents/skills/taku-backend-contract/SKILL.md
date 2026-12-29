---
name: taku-backend-contract
description: >-
  Shared HTTP API, stdio MCP, SQLite FTS5, and WASM export contract for Taku.
  Keep identical across Blood and Rust fallback implementations.
---

# Taku Backend & WASM Contract

The Solid 2.0 frontend (`web/`) and Obsidian vault (`~/StudioVault`) talk ONLY to this contract. Blood and Rust fallback backends must implement identical shapes.

## HTTP API (127.0.0.1:4177)
- `GET /api/health` → `{ ok: bool, engine: "blood" | "rust", vault_path: string, pending_approvals: number }`
- `GET /api/projects` / `GET /api/projects/:slug` / `PUT /api/projects/:slug`
- `POST /api/radar/scan` → shallow scan of `dev_roots` (README, manifest, git log, tags)
- `GET /api/content?platform=&status=` / `POST /api/content` / `PUT /api/content/:id`
- `GET /api/search?q=` → SQLite FTS5 ranked results across vault
- `GET /api/daily` / `GET /api/kiroku` (read-only `~/.kiroku/library.db`)
- `GET /api/approvals` / `POST /api/approvals/:id/approve` / `POST /api/approvals/:id/reject`
- `GET /api/events` → SSE stream (`vault.changed`, `job.status`, `approval.created`)
- `POST /api/hooks/:name` → optional `Dagu` / `n8n` webhook endpoint

## WASM Module Exports (`taku-wasm` <-> `web/src/lib/preview.ts`)
- `parseFrontmatter(raw: string): { frontmatter: Record<string, unknown>, body: string, errors: string[] }`
- `lintLinkedIn(text: string): { chars: number, foldIndex: number, overFold: boolean, warnings: string[] }`
- `splitXThread(text: string): string[]` (<= 280 chars per post)

## Safety Invariant
- MCP tools that publish externally or delete vault files MUST insert a row into `pending_approvals` and return `{ status: "pending_approval", approval_id }` instead of mutating immediately.
- Full schema details: `docs/ARCHITECTURE.md`.
