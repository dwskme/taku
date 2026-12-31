# Taku (卓) — System Architecture

## 1. Topology

```text
samirkc-studio/ (OSS Engine — "Taku")       ~/StudioVault/ (Private Obsidian Vault)
├── web/ (Svelte 5 + Bun + Vite 6)          ├── content/<channel>/<slug>.md
│   ├── bits-ui v2, svelte-sonner, lucide   ├── templates/ (custom YAML channels)
│   ├── CodeMirror 6 + paneforge            ├── projects/, daily/, library/, decisions/
│   ├── Lightweight SVG/canvas labs         ├── boards/ (Markdown Kanban)
│   └── Tailwind v4 (Hallmark Floor)        └── media/<slug>/
├── server/ (Live: Bun + Hono + SQLite)
│   ├── HTTP API + SSE (127.0.0.1:4177)     External Read-Only / CLI Bridges
│   ├── bun:sqlite (WAL + FTS5) index       ├── agy -p (Antigravity Pro, zero API key)
│   ├── @modelcontextprotocol/sdk (stdio)   ├── gh CLI (Issues + Projects v2 Kanban)
│   ├── chokidar watch + CLI installer      ├── ~/.kiroku/library.db
│   └── Approval Queue (site publish only)  ├── Apple Reminders (osascript)
└── experimental/blood/ (Study lane only)   └── ~/Development/* (shallow git only)
```

*Per **ADR-009**, the live backend (`server/`) runs on Bun + Hono + `bun:sqlite` + `@modelcontextprotocol/sdk` (20 stdio MCP tools + 4 playbooks). The earlier Blood `v0.0.26` backend is relocated under `experimental/blood/` strictly for language study and usability experiments, excluded from live builds and releases.*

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

- `GET /api/health` — engine name (`bun`/`blood`), vault path, pending approvals count.
- `GET /api/projects`, `GET /api/projects/:slug`, `PUT /api/projects/:slug`
- `POST /api/radar/scan` — shallow `dev_roots` scan (README, manifest, `git log -n 10`, tags).
- `GET /api/content?platform=&status=`, `POST /api/content`, `PUT /api/content/:id`, `DELETE /api/content/:id`
- `GET /api/search?q=` — ranked SQLite FTS5 query across `records_fts`.
- `GET /api/daily`, `GET /api/kiroku` — daily brief & read-only Kiroku media snapshot.
- `GET /api/approvals`, `POST /api/approvals/:id/approve`, `POST /api/approvals/:id/reject`
- `POST /api/ai/prompt` *(Phase 8)* — streaming SSE bridge spawning headless `agy -p` (cached Google AI Pro login, zero API key) with compact MCP tool instructions.
- `GET/POST/PATCH /api/github/issues` *(Phase 10)* — 2-way `gh` CLI wrapper for GitHub Issues & Projects v2 Kanban sync.
- `GET /api/tools`, `POST /api/tools/:name/install` *(Phase 8)* — probe & 1-click installer for optional native CLIs (`brew`/`uv`/`bun`) with streamed logs.
- `GET/PUT /api/settings` *(Phase 8)* — read/write `taku.toml` from the Settings UI.
- `POST /api/hooks/:name` — optional webhook trigger for **Dagu** or **n8n**.
- `GET /api/events` — SSE stream (`vault.changed`, `job.status`, `approval.created`).

## 5. Bidirectional Antigravity Pro & Zero-Think MCP Server

- **Direction 1 (Taku UI → Antigravity):** `/api/ai/prompt` invokes `~/.local/bin/agy -p` (or `agy` on `PATH`) and streams Markdown tokens over SSE into `@humanspeak/svelte-markdown`. Uses the cached Google AI Pro login — zero `GEMINI_API_KEY`.
- **Direction 2 (Antigravity IDE/App → Taku):** Stdio MCP server registered in `~/.gemini/config/mcp_config.json`, built with **`@modelcontextprotocol/sdk`**, exposing **20** deterministic single-shot action tools plus **4** MCP Prompts/Playbooks (`daily_plan`, `draft_launch_post`, `capture_decision`, `weekly_radar_review`):
  - **Vault & Library:** `vault_search`, `vault_read`, `vault_write`, `vault_delete`, `clip_url`
  - **Daily OS & Radar:** `daily_brief`, `focus_manage`, `projects_scan`, `kiroku_status`, `weekly_digest`
  - **Content, Visual & Media:** `content_list`, `content_create`, `content_delete`, `content_publish_site`*, `decision_create`, `media_list`
  - **Project Tracking:** `task_manage`, `gh_repo_view`, `gh_repo_edit`, `gh_issue_manage`

*\*Fast Autopilot policy (ADR-009): local vault, Library, Kanban, GitHub Issue, and diagram/media actions execute immediately. ONLY `content_publish_site` (publishing to `samirkc.dev`) enqueues into `pending_approvals` and waits for human approval.*

## 6. WASM Module Boundary (`taku-wasm` ↔ `web/src/lib/preview.ts`)

Shared pure functions executed at 0 ms inside the browser with zero duplicated rules:
- `parseFrontmatter(raw: string)` → `{ frontmatter, body, errors }`
- `lintLinkedIn(text: string)` → `{ chars, foldIndex, overFold, warnings }`
- `splitXThread(text: string)` → `string[]` (≤ 280 chars per post)
