---
name: taku-daily-brief
description: >-
  Build a calm, max-3 daily plan from ~/StudioVault/daily/, Apple Reminders,
  Kiroku watch/read status, and shallow git pulse across ~/Development/*.
---

# Taku Daily Brief

Synthesize your local day in under 30 seconds — zero KPI noise, zero guilt.

## Inputs (all local, read-only where external)
1. **Vault daily note & backlog:** `~/StudioVault/daily/YYYY-MM-DD.md` and `backlog.md`.
2. **Apple Reminders:** Incomplete due-today items via `osascript` (optional; skip silently if disabled/denied).
3. **Kiroku:** Read-only SQLite query against `~/.kiroku/library.db` (`media` + `progress` where status is watching/reading; skip if DB absent).
4. **Project Radar:** Shallow `git log -n 3 --oneline` across configured `dev_roots` (never full source reads).

## Output Format (strictly capped)
- **Today (max 3):** Concrete, finishable actions with rough minutes.
- **Content Spark (max 1):** One real commit/milestone worth turning into a post draft.
- **Unwind (max 2):** Current Kiroku anime/show/manga pick.
- **Parked:** Everything else stays calmly in `backlog.md`.
