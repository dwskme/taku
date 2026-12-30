# Experimental Blood Backend (`experimental/blood/`)

This directory preserves Taku's original Blood language backend (`v0.1.0`–`v0.7.5-beta`) strictly for **Blood language study, benchmarking, and usability testing**.

- **Excluded from live builds and releases:** Taku's active live engine is `server/` (Bun + Hono + `bun:sqlite` WAL/FTS5 + `@modelcontextprotocol/sdk`).
- **Running experimentally:** If you have the Blood compiler installed (`~/.blood/bin/blood`), run `blood run` inside `experimental/blood/` with `TAKU_PORT=4178` to compare behavior side-by-side.
