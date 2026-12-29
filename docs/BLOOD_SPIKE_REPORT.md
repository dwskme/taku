# Blood (`v0.0.26`) — Phase 1 Go/No-Go Spike Report

- **Date:** 2026-12-29
- **Toolchain:** `blood 0.0.26 (#26b18274, store vintage #33f2e756)` on Apple M3 Pro (`macos-arm64`)
- **Installed path:** `~/.blood/bin/blood` (downloaded in ~15s from official installer)
- **Spike directory:** `spikes/blood-gate/`

## Verdict: **CONDITIONAL GO** (keep Rust fallback contract)

Blood `v0.0.26` passed all **4 native spike tests** using official capability-gated packages with `allow_ffi: false`. Only the WebAssembly link step needs a one-time `brew install lld` (`wasm-ld`).

| Gate | Scope | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| **1. HTTP + JSON** | `@derive(http.Api)` service + `std.json.encode` | **PASS** | Official `pkg/http` (`0.1.0`) supports H1/H2/router/SSE/WS (`allow_ffi: false`). JSON health payload serialized cleanly. |
| **2. SQLite + FTS5** | `bsqlite.Database.open_rw` + `CREATE VIRTUAL TABLE ... fts5` + `MATCH` | **PASS** *(file DB)* | `pkg/bsqlite` (`0.1.0`) supports SQLite 3.55.0 + FTS5 + BM25 + Porter stemmer (`allow_ffi: false`). Note: `:memory:` returned `bsqlite.Error (tag 1)` — use a temp/file DB path (`~/StudioVault/.taku/index.db`). |
| **3. MCP** | Dual-era `mcp.Version` + `mcp.stdio` | **PASS** | Official `pkg/mcp` (`0.1.0`, `caps: []`, `allow_ffi: false`) ships dual-era `2025-06-18` / `2025-11-25` AND `2026-07-28` support. |
| **4. Blood → WASM** | Pure logic + `blood build --target wasm32-unknown` | **PENDING (`wasm-ld`)** | Pure function test passed. Target name is `wasm32-unknown` (not `wasm32-freestanding`). Link failed cleanly because `wasm-ld` is absent: `brew install lld` (or set `BLOOD_WASM_LD`). |

## Verified Test Output

```text
ok listed=0 picked=4 executed=1 passed=4 failed=0 skipped=0 refused=0 cached=3
```

## Caveats Before Production Use
- Blood is **early pre-alpha** with no backward-compatibility guarantee before `1.0`.
- First-party crypto/TLS modules are explicitly marked **unaudited** — keep Taku bound to `127.0.0.1` (use Tailscale for remote access).
- Keep the shared HTTP / MCP / SQLite FTS5 / WASM contract in `.agents/skills/taku-backend-contract/SKILL.md` so swapping to Rust remains low-friction if a breaking compiler release blocks progress.
