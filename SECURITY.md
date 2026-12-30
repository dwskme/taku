# Security Policy

## Local-First Security Model

Taku is designed as a **local-first studio engine** that runs on your own machine:

- **Loopback Binding:** The HTTP API (`server/`) binds to `127.0.0.1` by default and is not intended to be exposed directly to the public internet. For remote access across your own devices, use a private overlay network such as Tailscale.
- **No Required Cloud API Keys:** Antigravity integration uses your local `agy -p` session and stdio MCP over local pipes. No third-party API keys are stored in the repository.
- **Vault Isolation:** Personal notes, drafts, SQLite FTS5 indexes, and media live in your configured Obsidian vault (default `~/StudioVault`), separate from the source repository. Local configuration (`taku.toml`) and `.env*` files are gitignored.
- **Fast Autopilot & Approval Queue:** Local vault reads/writes, Library notes, Kanban/GitHub Issue helpers, and local diagram/media renders execute immediately. External publishing actions (such as publishing content to a live website) are gated behind the **Human Approval Queue** (`pending_approvals`) and require explicit approval before execution.
- **Allowlisted Tool Commands:** Optional CLI installation endpoints only execute predefined, allowlisted package commands and do not accept arbitrary shell strings.

## Reporting a Vulnerability

If you discover a security vulnerability in Taku (such as path traversal outside the vault, command injection in CLI wrappers, or unsafe CORS/binding defaults):

1. **Do not** open a public GitHub issue with exploit details.
2. Report it privately using [GitHub Private Vulnerability Reporting](https://github.com/dwskme/taku/security/advisories/new).
3. Include steps to reproduce, affected files/endpoints, and potential impact.

We aim to acknowledge reports within 72 hours and provide a fix or mitigation promptly.
