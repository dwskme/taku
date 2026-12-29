# Taku (卓) — System Architecture

## 1. Topology

```text
samirkc-studio/ (OSS Engine — "Taku")       ~/StudioVault/ (Private Obsidian Vault)
├── web/ (Solid 2.0 + Bun + Vite 8)         ├── content/{linkedin,x,reddit,blog}/
│   ├── Native History router (router.ts)   ├── projects/
│   ├── @kobalte/core v2.2                  ├── daily/
│   ├── CodeMirror 6 + YAML bar             ├── library/
│   └── Tailwind v4 (Swiss Editorial)       ├── decisions/
├── backend/ (Blood* or Rust fallback)      └── media/<slug>/
│   ├── HTTP API + SSE (127.0.0.1:4177)
│   ├── SQLite (WAL + FTS5) index           External Read-Only Adapters
│   ├── Stdio MCP Server (JSON-RPC 2.0)     ├── ~/.kiroku/library.db
│   ├── Vault Watcher & Job Runner          ├── Apple Reminders (osascript)
│   └── Approval Queue (pending_approvals)  ├── ~/Development/* (shallow git only)
└── shared/ (WASM preview & lint module)    └── samirkc.dev/src/data/brand-kit.json
```

*\*Blood (`v0.0.26`) is gated by `docs/BLOOD_SPIKE_REPORT.md`. Fallback is Rust (`Axum` + `rusqlite` + `wasm-bindgen`) behind the exact same contracts below.*

## 2. Vault YAML Frontmatter Schemas

| Folder | Required Fields | Optional Fields |
| :--- | :--- | :--- |
| `projects/<slug>.md` | `title`, `status`, `updated` | `repo_path`, `repo_url`, `tech[]`, `summary`, `latest_tag`, `content_angles[]` |
| `content/<platform>/<slug>.md` | `title`, `platform`, `status` (`idea`/`draft`/`ready`/`published`), `created` | `project`, `template`, `media[]`, `target_url`, `published_at` |
| `daily/YYYY-MM-DD.md` | `date` | `focus[]` (max 3), `spark`, `notes` |
| `library/<slug>.md` | `title`, `url`, `saved_at` | `tags[]`, `collection`, `status` (`ok`/`archived`/`dead`) |
| `decisions/<slug>.md` | `title`, `date`, `status` | `project`, `options[]`, `chosen`, `revisit_when` |

## 3. SQLite Index & Safety Tables (Rebuildable from Vault)

```sql
CREATE TABLE records (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,          -- project | content | daily | library | decision
  path TEXT UNIQUE NOT NULL,   -- relative to vault root
  title TEXT NOT NULL,
  platform TEXT,
  status TEXT,
  frontmatter_json TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE VIRTUAL TABLE records_fts USING fts5(
  title, body, content='records', content_rowid='rowid'
);

CREATE TABLE pending_approvals (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,        -- publish_site | delete_record | webhook_dispatch
  target_path TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  requested_by TEXT NOT NULL,  -- mcp | ui | dagu
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE job_runs (
  id TEXT PRIMARY KEY,
  job_name TEXT NOT NULL,
  status TEXT NOT NULL,        -- running | ok | failed
  log_tail TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
```

## 4. HTTP API & SSE (`127.0.0.1:4177`)

- `GET /api/health` — engine name (`blood`/`rust`), vault path, pending approvals count.
- `GET /api/projects`, `GET /api/projects/:slug`, `PUT /api/projects/:slug`
- `POST /api/radar/scan` — shallow `dev_roots` scan (README, manifest, `git log -n 10`, tags).
- `GET /api/content?platform=&status=`, `POST /api/content`, `PUT /api/content/:id`
- `GET /api/search?q=` — ranked SQLite FTS5 query across `records_fts`.
- `GET /api/daily`, `GET /api/kiroku` — daily brief & read-only Kiroku media snapshot.
- `GET /api/approvals`, `POST /api/approvals/:id/approve`, `POST /api/approvals/:id/reject`
- `POST /api/hooks/:name` — optional webhook trigger for **Dagu** or **n8n**.
- `GET /api/events` — SSE stream (`vault.changed`, `job.status`, `approval.created`).

## 5. Stdio MCP Server (14 Focused Tools)

- **Content:** `content_list`, `content_create`, `content_update`, `content_lint`, `content_publish_site`*
- **Radar:** `projects_scan`, `project_get_pulse`
- **Daily OS:** `daily_brief`, `task_upsert`, `kiroku_status`
- **Visuals & Decisions:** `card_render`, `media_list`, `decision_create`
- **Search:** `vault_search` (FTS5; pairs with `tobi/qmd` for semantic search)

*\*Mutating publishes and deletes MUST enqueue into `pending_approvals` and return `pending_approval` — never execute autonomously.*

## 6. WASM Module Boundary (`taku-wasm` ↔ `web/src/lib/preview.ts`)

Shared pure functions executed at 0 ms inside the browser with zero duplicated rules:
- `parseFrontmatter(raw: string)` → `{ frontmatter, body, errors }`
- `lintLinkedIn(text: string)` → `{ chars, foldIndex, overFold, warnings }`
- `splitXThread(text: string)` → `string[]` (≤ 280 chars per post)
