#!/usr/bin/env bun
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const rootDir = resolve(import.meta.dir, "..");
const serverEntry = join(rootDir, "server", "src", "index.ts");
const mcpEntry = join(rootDir, "server", "src", "mcp.ts");
const port = Number(process.env.TAKU_E2E_PORT || "4199");
const baseUrl = `http://127.0.0.1:${port}`;
const origin = "http://localhost:5173";

function assert(cond: unknown, msg: string): asserts cond {
	if (!cond) throw new Error(`E2E assertion failed: ${msg}`);
}

async function waitForHealth(timeoutMs = 15_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(`${baseUrl}/api/health`);
			if (res.ok) return;
		} catch {}
		await Bun.sleep(150);
	}
	throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

async function runHttpSmoke(vaultDir: string) {
	const configPath = join(vaultDir, "taku.toml");
	const server = Bun.spawn(["bun", serverEntry], {
		cwd: rootDir,
		env: {
			...process.env,
			TAKU_CONFIG_PATH: configPath,
			TAKU_VAULT_PATH: vaultDir,
			TAKU_PORT: String(port),
			TAKU_DEV_ROOTS: vaultDir,
			TAKU_KIROKU_DB: join(vaultDir, "missing-kiroku.db"),
			TAKU_ENABLE_REMINDERS: "false",
		},
		stdout: "pipe",
		stderr: "pipe",
	});

	try {
		await waitForHealth();
		let passed = 0;
		const check = (name: string) => {
			passed += 1;
			console.log(`  [ok] ${name}`);
		};

		// 1. GET /api/health + CORS header
		const hRes = await fetch(`${baseUrl}/api/health`, { headers: { Origin: origin } });
		assert(hRes.status === 200, `health status ${hRes.status}`);
		assert(hRes.headers.get("access-control-allow-origin") === origin, "health CORS origin");
		const health = (await hRes.json()) as { ok: boolean; engine: string };
		assert(health.ok && health.engine === "bun", `health payload: ${JSON.stringify(health)}`);
		check("GET /api/health + CORS (engine=bun)");

		// 2. OPTIONS CORS preflight on POST/PUT/DELETE routes
		for (const path of ["/api/demo/seed", "/api/content", "/api/projects/taku", "/api/settings"]) {
			const pre = await fetch(`${baseUrl}${path}`, {
				method: "OPTIONS",
				headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
			});
			assert(pre.status === 204, `preflight ${path} status ${pre.status}`);
			assert(pre.headers.get("access-control-allow-origin") === origin, `preflight ${path} CORS`);
		}
		check("OPTIONS CORS preflight on POST/PUT/DELETE routes");

		// 3. POST /api/demo/seed (and non-destructive idempotency)
		const seedRes = await fetch(`${baseUrl}/api/demo/seed`, {
			method: "POST",
			headers: { Origin: origin },
		});
		assert(seedRes.status === 200, `seed status ${seedRes.status}`);
		const seed = (await seedRes.json()) as { ok: boolean; seeded: number };
		assert(seed.ok && seed.seeded >= 8, `seeded count ${seed.seeded}`);
		const seed2 = (await (await fetch(`${baseUrl}/api/demo/seed`, { method: "POST" })).json()) as {
			ok: boolean;
			seeded: number;
		};
		assert(seed2.ok && seed2.seeded === 0, `idempotent re-seed expected 0, got ${seed2.seeded}`);
		check(`POST /api/demo/seed (seeded=${seed.seeded}, idempotent=0)`);

		// 4. GET /api/daily + POST/PUT/DELETE /api/daily/focus
		const daily = (await (await fetch(`${baseUrl}/api/daily`)).json()) as {
			backlog_items: { text: string; done: boolean }[];
		};
		assert(daily.backlog_items.length >= 3, "daily seeded backlog_items");
		const focus = (await (
			await fetch(`${baseUrl}/api/daily/focus`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text: "Verify E2E live TCP" }),
			})
		).json()) as { backlog_items: { text: string; done: boolean }[] };
		assert(
			focus.backlog_items.some((i) => i.text === "Verify E2E live TCP" && !i.done),
			"daily focus add",
		);
		const focusEdited = (await (
			await fetch(`${baseUrl}/api/daily/focus`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text: "Verify E2E live TCP", new_text: "Verify E2E edited", done: true }),
			})
		).json()) as { backlog_items: { text: string; done: boolean }[] };
		assert(
			focusEdited.backlog_items.some((i) => i.text === "Verify E2E edited" && i.done),
			"daily focus edit",
		);
		const focusDeleted = (await (
			await fetch(`${baseUrl}/api/daily/focus`, {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text: "Verify E2E edited" }),
			})
		).json()) as { backlog_items: { text: string; done: boolean }[] };
		assert(
			!focusDeleted.backlog_items.some((i) => i.text === "Verify E2E edited"),
			"daily focus delete",
		);
		check("GET /api/daily + POST/PUT/DELETE /api/daily/focus");

		// 5. GET /api/projects
		const projects = (await (await fetch(`${baseUrl}/api/projects`)).json()) as { slug: string }[];
		assert(projects.length >= 2, `projects len ${projects.length}`);
		check(`GET /api/projects (${projects.length})`);

		// 6. GET /api/content + POST + DELETE /api/content/:id (Fast Autopilot)
		const content = (await (await fetch(`${baseUrl}/api/content`)).json()) as { id: string }[];
		assert(content.length >= 2, `content len ${content.length}`);
		const created = (await (
			await fetch(`${baseUrl}/api/content`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					slug: "e2e-note",
					title: "E2E Live Draft",
					platform: "blog",
					status: "draft",
					body: "Live TCP verification body.",
				}),
			})
		).json()) as { id: string };
		assert(created.id === "blog--e2e-note", `created id ${created.id}`);
		const delRes = await fetch(`${baseUrl}/api/content/${created.id}`, { method: "DELETE" });
		assert(delRes.status === 200, `delete content status ${delRes.status}`);
		check("GET /api/content + POST + DELETE /api/content/:id");

		// 7. GET /api/search?q=taku
		const search = (await (await fetch(`${baseUrl}/api/search?q=taku`)).json()) as {
			hits: unknown[];
		};
		assert(search.hits.length >= 1, "search hits >= 1");
		check(`GET /api/search?q=taku (${search.hits.length} hits)`);

		// 8. GET /api/approvals
		const approvals = (await (await fetch(`${baseUrl}/api/approvals`)).json()) as {
			status: string;
		}[];
		assert(approvals.some((a) => a.status === "pending"), "pending approval seeded");
		check(`GET /api/approvals (${approvals.length})`);

		// 9. GET /api/tools/status + POST /api/tools/:name/install allowlist
		const tools = (await (await fetch(`${baseUrl}/api/tools/status`)).json()) as {
			name: string;
			install_cmd?: string;
		}[];
		assert(tools.length >= 10, `tools len ${tools.length}`);
		assert(tools.every((t) => Boolean(t.install_cmd)), "tools have install_cmd");
		const badInstall = await fetch(`${baseUrl}/api/tools/rm-rf/install`, { method: "POST" });
		assert(badInstall.status === 400, `bad tool install status ${badInstall.status}`);
		check(`GET /api/tools/status (${tools.length} tools) + install allowlist`);

		// 10. GET /api/decisions
		const decisions = (await (await fetch(`${baseUrl}/api/decisions`)).json()) as unknown[];
		assert(decisions.length >= 1, "decisions >= 1");
		check(`GET /api/decisions (${decisions.length})`);

		// 11. GET /api/media + GET /api/media/file/taku/architecture.svg
		const media = (await (await fetch(`${baseUrl}/api/media`)).json()) as unknown[];
		assert(media.length >= 3, `media len ${media.length}`);
		const svgRes = await fetch(`${baseUrl}/api/media/file/taku/architecture.svg`);
		assert(svgRes.status === 200, `svg status ${svgRes.status}`);
		assert(
			(svgRes.headers.get("content-type") ?? "").includes("image/svg+xml"),
			"svg content-type",
		);
		const svgBody = await svgRes.text();
		assert(svgBody.includes("<svg"), "svg body");
		check("GET /api/media + GET /api/media/file/taku/architecture.svg");

		// 12. POST /api/hooks/investor-demo + GET /api/jobs
		const hookRes = await fetch(`${baseUrl}/api/hooks/investor-demo`, { method: "POST" });
		assert(hookRes.status === 200, `hook status ${hookRes.status}`);
		const jobs = (await (await fetch(`${baseUrl}/api/jobs`)).json()) as { job_name: string }[];
		assert(jobs.some((j) => j.job_name === "investor-demo"), "job logged");
		check("POST /api/hooks/investor-demo + GET /api/jobs");

		// 13. GET /api/kiroku
		const kiroku = (await (await fetch(`${baseUrl}/api/kiroku`)).json()) as {
			available: boolean;
			items: unknown[];
		};
		assert(kiroku.available === false && Array.isArray(kiroku.items), "kiroku graceful fallback");
		check("GET /api/kiroku");

		// 14. GET/PUT /api/settings (taku.toml)
		const getSettings = (await (await fetch(`${baseUrl}/api/settings`)).json()) as {
			settings: { studio: { name: string } };
		};
		assert(getSettings.settings.studio.name === "Taku", "default settings name");
		const putSettings = (await (
			await fetch(`${baseUrl}/api/settings`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ studio: { name: "Taku E2E" } }),
			})
		).json()) as { ok: boolean; settings: { studio: { name: string } } };
		assert(putSettings.ok && putSettings.settings.studio.name === "Taku E2E", "put settings");
		check("GET/PUT /api/settings (taku.toml)");

		// 15. GET /api/events (SSE connected)
		const ac = new AbortController();
		const sseRes = await fetch(`${baseUrl}/api/events`, { signal: ac.signal });
		assert(sseRes.status === 200, `events status ${sseRes.status}`);
		assert((sseRes.headers.get("content-type") ?? "").includes("text/event-stream"), "SSE content-type");
		const reader = sseRes.body?.getReader();
		assert(reader, "SSE reader");
		const firstChunk = await reader.read();
		const sseText = new TextDecoder().decode(firstChunk.value);
		assert(sseText.includes("event: connected"), `SSE connected event: ${sseText}`);
		ac.abort();
		check("GET /api/events SSE stream");

		// 16. POST /api/ai/prompt validation
		const aiBad = await fetch(`${baseUrl}/api/ai/prompt`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ prompt: "" }),
		});
		assert(aiBad.status === 400, `ai/prompt empty validation status ${aiBad.status}`);
		check("POST /api/ai/prompt validation");

		// 17. GET/PUT/DELETE /api/library CRUD + FTS5
		const putNote = (await (
			await fetch(`${baseUrl}/api/library/e2e-architecture-note`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title: "E2E Architecture Note",
					tags: ["architecture", "fts5"],
					body: "Local-first Markdown note indexed in SQLite FTS5.",
				}),
			})
		).json()) as { slug: string; path: string };
		assert(putNote.slug === "e2e-architecture-note", `library put slug ${putNote.slug}`);
		const listNotes = (await (await fetch(`${baseUrl}/api/library`)).json()) as { slug: string }[];
		assert(listNotes.some((n) => n.slug === "e2e-architecture-note"), "library list contains note");
		const getNote = (await (
			await fetch(`${baseUrl}/api/library/e2e-architecture-note`)
		).json()) as { title: string; tags: string[] };
		assert(getNote.title === "E2E Architecture Note" && getNote.tags.includes("fts5"), "library get");
		const delNote = await fetch(`${baseUrl}/api/library/e2e-architecture-note`, {
			method: "DELETE",
		});
		assert(delNote.status === 200, `library delete status ${delNote.status}`);
		check("GET/PUT/DELETE /api/library CRUD");

		// 18. GET /api/plugins (built-ins + vault taku-plugin.json)
		const pluginDir = join(vaultDir, "plugins", "demo-app");
		mkdirSync(pluginDir, { recursive: true });
		writeFileSync(
			join(pluginDir, "taku-plugin.json"),
			JSON.stringify({
				id: "demo-app",
				name: "Demo Local App",
				version: "0.1.0",
				kind: "hybrid",
				description: "Test manifest plugin",
			}),
			"utf8",
		);
		const pluginsRes = (await (await fetch(`${baseUrl}/api/plugins`)).json()) as {
			plugins: { id: string; source: string }[];
			mcp_config_snippet: { mcpServers?: { taku?: unknown } };
		};
		assert(pluginsRes.plugins.some((p) => p.id === "taku-mcp"), "builtin taku-mcp plugin");
		assert(pluginsRes.plugins.some((p) => p.id === "demo-app" && p.source === "vault"), "vault plugin");
		assert(Boolean(pluginsRes.mcp_config_snippet?.mcpServers?.taku), "mcp_config_snippet");
		check(`GET /api/plugins (${pluginsRes.plugins.length} plugins)`);

		// 19. GET /api/github/repo & /api/github/issues graceful fallback on non-git dir
		const ghRepo = (await (
			await fetch(`${baseUrl}/api/github/repo?path=${encodeURIComponent(vaultDir)}`)
		).json()) as { available: boolean; reason?: string };
		assert(ghRepo.available === false && Boolean(ghRepo.reason), "github repo graceful fallback");
		const ghIssues = (await (
			await fetch(`${baseUrl}/api/github/issues?path=${encodeURIComponent(vaultDir)}`)
		).json()) as { available: boolean; issues: unknown[] };
		assert(ghIssues.available === false && Array.isArray(ghIssues.issues), "github issues fallback");
		check("GET /api/github/repo + /api/github/issues graceful fallback");

		console.log(`HTTP E2E passed: ${passed}/19 checks`);
	} finally {
		try {
			server.kill("SIGTERM");
		} catch {}
		await Promise.race([server.exited, Bun.sleep(2000)]);
	}
}

async function runMcpSmoke(vaultDir: string) {
	const payload =
		[
			JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "initialize",
				params: {
					protocolVersion: "2025-11-25",
					capabilities: {},
					clientInfo: { name: "taku-e2e", version: "0.7.5-beta" },
				},
			}),
			JSON.stringify({
				jsonrpc: "2.0",
				method: "notifications/initialized",
			}),
			JSON.stringify({
				jsonrpc: "2.0",
				id: 2,
				method: "tools/list",
				params: {},
			}),
			JSON.stringify({
				jsonrpc: "2.0",
				id: 3,
				method: "prompts/list",
				params: {},
			}),
			JSON.stringify({
				jsonrpc: "2.0",
				id: 4,
				method: "tools/call",
				params: { name: "daily_brief", arguments: {} },
			}),
		].join("\n") + "\n";

	const proc = Bun.spawn(["bun", mcpEntry], {
		cwd: rootDir,
		env: {
			...process.env,
			TAKU_VAULT_PATH: vaultDir,
			TAKU_KIROKU_DB: join(vaultDir, "missing-kiroku.db"),
			TAKU_ENABLE_REMINDERS: "false",
		},
		stdin: new Blob([payload]),
		stdout: "pipe",
		stderr: "pipe",
	});

	const stdout = await new Response(proc.stdout).text();
	const exitCode = await proc.exited;
	assert(exitCode === 0, `mcp exit code ${exitCode}`);

	const lines = stdout
		.split("\n")
		.map((l) => l.trim())
		.filter((l) => l.startsWith("{"));
	assert(lines.length >= 4, `expected >= 4 JSON-RPC responses, got ${lines.length}`);

	const initResp = JSON.parse(lines[0]) as { id: number; result?: { serverInfo?: { name: string } } };
	assert(initResp.id === 1 && initResp.result?.serverInfo?.name === "taku", "mcp initialize response");

	const listResp = JSON.parse(lines[1]) as { id: number; result?: { tools?: { name: string }[] } };
	const tools = listResp.result?.tools ?? [];
	assert(listResp.id === 2 && tools.length === 17, `mcp tools/list expected 17 tools, got ${tools.length}`);

	const promptsResp = JSON.parse(lines[2]) as {
		id: number;
		result?: { prompts?: { name: string }[] };
	};
	const prompts = promptsResp.result?.prompts ?? [];
	assert(promptsResp.id === 3 && prompts.length >= 4, `mcp prompts/list expected >= 4, got ${prompts.length}`);

	const callResp = JSON.parse(lines[3]) as {
		id: number;
		result?: { content?: { text?: string }[] };
	};
	assert(callResp.id === 4 && (callResp.result?.content?.[0]?.text ?? "").includes("backlog"), "mcp daily_brief call");

	console.log(
		`  [ok] live stdio MCP initialize + tools/list (${tools.length} tools) + prompts/list (${prompts.length} playbooks) + daily_brief call`,
	);
}

const tempVault = mkdtempSync(join(tmpdir(), "taku-e2e-"));
try {
	console.log(`Running Taku v0.7.5-beta live E2E smoke on ${baseUrl} (vault: ${tempVault})`);
	await runHttpSmoke(tempVault);
	await runMcpSmoke(tempVault);
	console.log("ALL LIVE E2E CHECKS PASSED");
} finally {
	rmSync(tempVault, { recursive: true, force: true });
}
