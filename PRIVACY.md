# Privacy Policy — Taku

Taku is a **local-first** studio engine.

- **Your files stay on your machine:** Canonical data lives in plain Markdown/YAML inside your configured vault (default `~/StudioVault`).
- **Zero telemetry:** Taku does not collect analytics, crash reports, usage metrics, or account profiles.
- **No mandatory cloud APIs:** Built-in deterministic tools, SQLite FTS5 search, and local adapters run completely offline.
- **Approval gate for external actions:** Outbound actions (site publishing, GitHub releases, webhooks, optional MCP schedulers) pause in `pending_approvals` until you explicitly approve them.
- **Secrets handling:** API tokens for opt-in third-party tools are never exported in portable config bundles (`/api/customization/export` redacts sensitive keys).
