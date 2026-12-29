---
name: taku-context-guard
description: >-
  Context-saving and direct-to-point protocol for Taku (samirkc-studio).
  Activate on every coding, planning, or research session in this repo.
---

# Taku Context Guard

Enforce minimal context burn and direct, ADHD-friendly execution across Taku.

## Rules

1. **Output discipline:** Combine `ponytail` (smallest complete change) and `i-have-adhd` (lead with next action, numbered steps, cap lists at 5, zero filler).
2. **External repo boundary:** NEVER bulk-read source trees under `~/Development/*`. For Project Radar, inspect only `README.md`, manifest (`package.json`/`Cargo.toml`/`pyproject.toml`), `git log -n 10 --oneline`, and latest tag.
3. **Search before reading:** Query `qmd` (when installed), SQLite FTS5, or `codebase-memory` graph tools before opening whole directories.
4. **Offload heavy output:** Route bulky command logs, build output, or multi-file diffs through concise commands (`head`, `tail`, `--stat`) or context-mode MCP.
5. **Persist state once:** Update `.agents/memory.md` after every architectural milestone so future sessions never re-derive locked decisions.

## Never Read Into Context
- `node_modules/`, `web/dist/`, `target/`, `spikes/**/build/`, `*.db`, generated media binaries, or full external repo histories.
