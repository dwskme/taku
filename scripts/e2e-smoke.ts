#!/usr/bin/env bun
import { mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const rootDir = resolve(import.meta.dir, "..");
const backendDir = join(rootDir, "backend");
const bloodBin = process.env.BLOOD_BIN || join(homedir(), ".blood", "bin", "blood");
const port = Number(process.env.TAKU_E2E_PORT || "4199");
const baseUrl = `http://127.0.0.1:${port}`;
const origin = "http://localhost:5173";

function assert(cond: unknown, msg: string): asserts cond {
	if (!cond) throw new Error(`E2E assertion failed: ${msg}`);
}

async function waitForHealth(timeoutMs = 30_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(`${baseUrl}/api/health`);
			if (res.ok) return;
		} catch {}
		await Bun.sleep(200);
	}
	throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

async function runHttpSmoke(vaultDir: string) {
	const server = Bun.spawn([bloodBin, "run"], {
		cwd: backendDir,
		env: {
			...process.env,
			TAKU_VAULT_PATH: vaultDir,
			TAKU_PORT: String(port),
			TAKU_DEV_ROOTS: vaultDir,
			TAKU_KIROKU_DB: join(vaultDir, "missing-kiroku.db"),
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
		assert(health.ok && health.engine === "blood", "health payload");
		check("GET /api/health + CORS");

		// 2. OPTIONS CORS preflight on POST/PUT routes
		for (const path of ["/api/demo/seed", "/api/content", "/api/projects/taku"]) {
			const pre = await fetch(`${baseUrl}${path}`, {
				method: "OPTIONS",
				headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
			});
			assert(pre.status === 204, `preflight ${path} status ${pre.status}`);
			assert(pre.headers.get("access-control-allow-origin") === origin, `preflight ${path} CORS`);
		}
		check("OPTIONS CORS preflight on POST/PUT routes");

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

		// 4. GET /api/daily + POST /api/daily/focus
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
		check("GET /api/daily + POST /api/daily/focus");

		// 5. GET /api/projects
		const projects = (await (await fetch(`${baseUrl}/api/projects`)).json()) as { slug: string }[];
		assert(projects.length >= 2, `projects len ${projects.length}`);
		check(`GET /api/projects (${projects.length})`);

		// 6. GET /api/content + POST /api/content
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
		check("GET /api/content + POST /api/content");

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

		// 9. GET /api/tools/status
		const tools = (await (await fetch(`${baseUrl}/api/tools/status`)).json()) as unknown[];
		assert(tools.length === 8, `tools len ${tools.length}`);
		check("GET /api/tools/status (8 tools)");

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

		console.log(`HTTP E2E passed: ${passed}/13 checks`);
	} finally {
		try {
			server.kill("SIGTERM");
		} catch {}
		await Promise.race([server.exited, Bun.sleep(2000)]);
	}
}

async function runMcpSmoke(vaultDir: string) {
	const payload = [
		JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: {
				protocolVersion: "2025-11-25",
				capabilities: {},
				clientInfo: { name: "taku-e2e", version: "0.7.5" },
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
	].join("\n") + "\n";

	const proc = Bun.spawn([bloodBin, "run", "--", "mcp"], {
		cwd: backendDir,
		env: {
			...process.env,
			TAKU_VAULT_PATH: vaultDir,
			TAKU_KIROKU_DB: join(vaultDir, "missing-kiroku.db"),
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
	assert(lines.length >= 2, `expected >= 2 JSON-RPC responses, got ${lines.length}`);

	const initResp = JSON.parse(lines[0]) as { id: number; result?: { serverInfo?: { name: string } } };
	assert(initResp.id === 1 && initResp.result?.serverInfo?.name === "taku", "mcp initialize response");

	const listResp = JSON.parse(lines[1]) as { id: number; result?: { tools?: { name: string }[] } };
	const tools = listResp.result?.tools ?? [];
	assert(listResp.id === 2 && tools.length === 9, `mcp tools/list expected 9 tools, got ${tools.length}`);
	console.log(`  [ok] live stdio MCP initialize + tools/list (${tools.length} tools)`);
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
