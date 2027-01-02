# Taku (卓)

Local-first personal engineering & creative studio — backed by plain Markdown + YAML in Obsidian (`~/StudioVault`), a rebuildable SQLite FTS5 index, and bidirectional Antigravity Pro / MCP control.

> **Public Beta (`v0.8.0-beta`):** Ready for daily dogfooding and beta testing. Engine stays here (`samirkc-studio`); your personal content, tasks, and media stay separate in `~/StudioVault` (auto-bootstrapped on startup).

## Why Taku (Motivation)

Solo engineers and builders end up scattering one workflow across half a dozen heavy tabs or Docker stacks: Obsidian for notes, local git repos in one terminal, GitHub Issues in a browser, drafts in another editor, diagrams in a third tool, and demo recordings in a fourth.

Taku pulls those threads into one calm, local-first workbench:
- **Plain-file ownership:** Every project card, post draft, decision, note, and storyboard is Markdown + YAML in `~/StudioVault`. Open it directly in Obsidian or version it with git.
- **Fast and light:** Bun + Hono + `bun:sqlite` (WAL + FTS5) runs at ~20 MB idle RAM. No Docker, Postgres, Redis, or cloud accounts required.
- **Zero paid AI API keys:** Connects bidirectionally to Antigravity Pro using your cached login via headless `agy -p` SSE and a local stdio MCP server.
- **Fast Autopilot with a real safety gate:** Local vault edits, Library saves, Kanban moves, and diagram/media outputs execute immediately. Only publishing to `samirkc.dev` waits in the Human Approval Queue (`pending_approvals`).

## What's Shipped in `v0.8.0-beta`

- **Backend (`server/`):** Bun + Hono + `bun:sqlite` (WAL + FTS5) + `@modelcontextprotocol/sdk` + `chokidar` live vault watcher.
- **Bidirectional MCP:** 20 single-shot stdio MCP tools + 4 playbooks (`vault_search`, `vault_read`, `vault_write`, `clip_url`, `daily_brief`, `focus_manage`, `projects_scan`, `content_manage`, `gh_issue_manage`, and more).
- **3-Tier AI Router & Streaming:** Tier 1 instant local tool routing + Tier 2/3 `agy -p` SSE streaming straight into the editor and side panels.
- **Frontend (`web/`):** Svelte 5 (Runes) + Vite 6 + Tailwind CSS v4 + `bits-ui` v2 + `svelte-sonner` + `@number-flow/svelte` + `lucide-svelte` + CodeMirror 6 + `paneforge`. Hallmark Anti-AI-Slop Floor UI with **6 themes** (`Blood`, `Midnight`, `Swiss`, `Industrial`, `Forest`, `Mocha`).
- **All 8 Rooms:**
  1. **Desk (`/`)** — Daily focus, quick capture, Live Queue drawer, pending approvals, Kiroku unwind strip.
  2. **Project Radar (`/radar`)** — Shallow local scan of `~/Development/*` (sanitized READMEs, detected tech stacks, tags), Git Diff viewer, table/list views, and **Weekly Digest** drawer.
  3. **Board (`/board`)** — 2-way Kanban DnD board backed by `boards/tasks.md` + `gh` Issues/Projects sync.
  4. **Content Studio (`/studio`)** — CodeMirror 6 editor inside resizable split panes, custom YAML templates, prose lint, editorial calendar, and Mood/Style Humanizer kit generator.
  5. **Knowledge Library (`/library`)** — Markdown notes CRUD, `defuddle` web clipper, RSS inbox (stub/minimal), snippets, knowledge graph view, PDF preview, and FTS5 search.
  6. **Visual Lab (`/visual`)** — Custom SVG node canvas, bare `<canvas>` sketch whiteboard, SVG editorial/code cards, optional `d2` CLI render, ADRs, and native CLI toolbelt status strip.
  7. **Offline Media Lab (`/media`)** — Audio waveform canvas, voice beats, GIF/Video dual-mode storyboards, VHS `.tape` generator, vault media gallery, and **automation webhooks**.
  8. **Settings & Plugins (`/settings`)** — 6-theme switcher, `taku.toml` editor, 1-click CLI installer, plugin catalog, and 20-tool / 4-playbook MCP Inspector.
- **Experimental Study Lane (`experimental/blood/`):** The earlier Blood `v0.0.26` backend is preserved strictly for language study and excluded from live builds and releases.

## Quick Start

```bash
# 1. Install dependencies
bun install
bun install --cwd server
bun install --cwd web

# 2. Optional: copy portable config template (auto-bootstraps with defaults otherwise)
# cp taku.example.toml taku.toml
# Optional sandbox vault: TAKU_VAULT_DIR=/tmp/taku-sandbox bun run studio

# 3. Start API (127.0.0.1:4177) + Svelte 5 studio (http://localhost:5173)
bun run studio
```

Open `http://localhost:5173` and click **Load Demo Workspace** on Desk (or press `⌘K` → *Load Demo Workspace*) to non-destructively seed sample projects, drafts, an architecture SVG, a storyboard + VHS `.tape`, and a pending approval.

## Connect Antigravity Pro (Zero API Key)

1. **Antigravity IDE / App → Taku (stdio MCP):** Add Taku to `~/.gemini/config/mcp_config.json`:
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
2. **Taku UI → Antigravity (`agy -p`):** Prompts from the Taku UI stream responses over SSE via your local `agy -p` CLI using your cached Google AI Pro login.

## Daily Usage

- **Focus & Queue:** Manage up to 3 daily focus items on Desk; watch background jobs in the Live Queue drawer; review `Weekly Digest` before shipping posts.
- **Radar & Board:** Scan `~/Development/*` in Radar, inspect repo diffs without leaving Taku, drag Kanban cards across columns, and sync open issues with `gh`.
- **Draft & Kit:** Write in Content Studio using custom YAML templates, run prose lint, generate a Mood/Style Humanizer kit across platforms, and publish MDX to `samirkc.dev` through the Approval Queue.
- **Clip & Connect:** Clip articles into `~/StudioVault/library/`, pull RSS feeds, save reusable snippets, inspect links in the graph view, and search everything via SQLite FTS5.
- **Visual & Media:** Build diagrams on Node Canvas or Sketch, export SVGs, compose GIF/Video storyboards with voice beats and VHS `.tape` files.
- **CLI helpers:**
  ```bash
  bun run brand
  bun run new -- project my-slug "Project Title"
  bun run new -- article my-slug "Article Title"
  bun run publish -- drafts/projects/my-slug.mdx
  bun run setup:tools
  ```

## Integration Surfaces — MCP vs CLI vs HTTP API

Pick the lightest surface that fits your workflow:

| Surface | Best For | Command / Entry |
| :--- | :--- | :--- |
| **Stdio MCP** (28 tools + 4 playbooks) | Antigravity, Claude Code, Cursor tool calls inside an agent session | `bun run mcp` |
| **`mcp2cli` Wrapper** | Cutting MCP tool-schema token spend (~96%) with on-demand calls | `mcp2cli --stdio 'bun run mcp' --list` |
| **Unified `taku` CLI** (`--json`) | Fast zero-daemon terminal scripts, CI checks, cron jobs, human use | `bun run taku -- doctor --json` |
| **HTTP API + SSE** (`:4177`) | Web UI, webhooks, external dashboards, live event streaming | `bun run --cwd server start` |

### Antigravity MCP Config
```json
{
  "mcpServers": {
    "taku": {
      "command": "bun",
      "args": ["run", "--cwd", "/absolute/path/to/samirkc-studio", "mcp"]
    }
  }
}
```

### Unified `taku` CLI Quick Reference
```bash
bun run taku -- help
bun run taku -- doctor [--json]          # Check vault folders, duplicates & FTS5 index
bun run taku -- onboarding [--json]      # Tool readiness & fallback guidance
bun run taku -- audit [--json]           # csl-core policy scan & token budget check
bun run taku -- triage [--json]          # Calm max-3 morning focus plan
bun run taku -- tones [--json]           # List tone/pre-prompt presets
bun run taku -- launch-kit <slug>        # 4-channel launch kit from recent git commits
bun run taku -- campaign <slug>          # Export campaign bundle Markdown
bun run taku -- backup [--json]          # Versioned backup manifest in .taku/backups/
bun run taku -- search <query>           # Instant SQLite FTS5 vault search
bun run taku -- playbooks                # Deterministic Yes/No playbooks
bun run taku -- mcp2cli                  # Copyable low-token mcp2cli commands
bun run taku -- ai status|probe          # Inspect & probe all LLM providers
bun run taku -- ai models <id>           # Discover live models from provider endpoint
bun run taku -- ai test <id>             # Live completion/CLI test with latency (ms)
```

## Verification & QA

```bash
# Server unit/security tests + typecheck + live HTTP/MCP/CLI E2E + web checks
bun test server/src/
bun run test:all

# Automated QA audit (path hygiene, Radar sanitization, template isolation)
bun run qa

# Production frontend build (code-split, zero chunk warnings)
bun run web:build
```

## Thorough Testing Playbook (`v0.9.0-beta`)

Always test against an isolated sandbox vault so your real `~/StudioVault` stays untouched:

```bash
mkdir -p /tmp/taku-test
TAKU_VAULT_DIR=/tmp/taku-test bun run --cwd server start
# In a second terminal:
bun run --cwd web dev -- --port 5173
```

1. **Desk (`/`) & Themes:** Toggle softened `Ink` (slate dark) ↔ `Paper` (warm stone light), check contrast, press `?` for Shortcuts modal (`Esc` to close).
2. **Radar (`/radar`):** Test **Discover & Import** picker (selective checkboxes, persistent **Ignore/Unignore**, **Ignored (N)** badge, **Remove All Duplicates**), Search/Filter, Add Project (Git URL import).
3. **Board (`/board`) & Multi-Turn Chat:** Click **Run** on any task card to test the 0-token Decision-Tree runner with inline **Approve & Queue / Mark Done / Skip** buttons; test multi-turn chat history and Mode hints (`Quick Action`, `Story Draft`, `Deep Tech`, `Review`, `Task Runner`).
4. **Studio (`/studio`):** Toggle **Draft Assistant** (1-line "When to use" hints per style), test Tone Preset + `Pre-prompt`, `Critique` scorecard (5 axes + 3 personas + `Apply hook`), Obsidian conflict banner.
5. **Library (`/library`):** Test Quick Ingest form + Knowledge Graph `nodes·edges` badge.
6. **Visual (`/visual`) & Media (`/media`):** Click `Social OG Card (1200×630)` preset + Lightbox Zoom; check tabbed Media Lab (`Storyboard & Voice`, `Assets`, `Render Jobs`), `30s style` + `Voiceover Script`.
7. **Settings (`/settings`):** Check 4 tabs (`AI & Plugins`, `General & Theme`, `Tools & CLI`, `Security & Doctor`):
   - **LLM Provider Workbench:** click **Models** / **Live Test**, pick exact `agy`/`claude`/`codex` model preset chips, add a custom `openai-compat` provider, verify `Save Routing`.
   - **Security & Doctor:** click **Test Providers**, **Run Doctor**, **Backup Snapshot**, **Export Config**, **Run Policy Audit**, and toggle **Kill-Switch**.
8. **Responsive:** Check `768×900` (tablet drawer) and `375×812` (zero horizontal overflow).

Report bugs or feedback at https://github.com/dwskme/taku/issues.

## Documentation
- [docs/PROJECT.md](docs/PROJECT.md) — product spec, modules, browser-first & CLI toolbelt, Phases 0–12 roadmap
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — vault schemas, SQLite FTS5, Bun/Hono/MCP & Antigravity contracts
- [docs/DECISIONS.md](docs/DECISIONS.md) — ADRs (including ADR-009) and reversal triggers
- [PRIVACY.md](PRIVACY.md) · [SECURITY.md](SECURITY.md) · [NOTICE](NOTICE) · [LICENSE](LICENSE)
- [taku.example.toml](taku.example.toml) — portable local configuration template
