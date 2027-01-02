import { Database } from "bun:sqlite";
import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { ensureNonEmptyReply, handleAiPrompt, verifyPlannedToolEffects } from "./ai.ts";
import { saveAiRouting } from "./ai-routing.ts";
import { resolveConfig } from "./config.ts";
import { openReadyDb } from "./db.ts";
import { ensureVaultDirs, writeProject } from "./vault.ts";

test("verifyPlannedToolEffects flags missing side effects as no_op and real writes as verified_done", () => {
	const before = {
		contentPaths: new Set(["content/blog/old.md"]),
		focusSignature: "[]",
		taskIds: new Set(["t-1"]),
		decisionPaths: new Set<string>(),
	};
	const after = {
		contentPaths: new Set(["content/blog/old.md"]),
		focusSignature: '[{"text":"Ship","done":false}]',
		taskIds: new Set(["t-1"]),
		decisionPaths: new Set<string>(),
	};

	const results = verifyPlannedToolEffects(
		[
			{ name: "content_create", icon: "pen-line", summary: "draft" },
			{ name: "focus_manage", icon: "check-square", summary: "focus" },
		],
		before,
		after,
		0,
	);

	expect(results[0]?.status).toBe("no_op");
	expect(results[1]?.status).toBe("verified_done");
	expect(results[1]?.artifact_path).toBe("daily/backlog.md");
});

test("ensureNonEmptyReply synthesizes honest fallback when SSE text is empty", () => {
	expect(ensureNonEmptyReply("Hello", [], 0)).toBe("Hello");
	expect(ensureNonEmptyReply("   ", ["daily/backlog.md"], 0)).toContain("daily/backlog.md");
	expect(ensureNonEmptyReply("", [], 0)).toContain("exit code 0");
});

test("ai.ts local Ollama tier reads base_url and default_model from ai-routing.json (#72)", async () => {
	const vault = mkdtempSync(join(tmpdir(), "taku-ai-ollama-"));
	const prevVaultDir = process.env.TAKU_VAULT_DIR;
	const prevOllamaUrl = process.env.TAKU_OLLAMA_URL;
	const prevOllamaModel = process.env.TAKU_OLLAMA_MODEL;
	ensureVaultDirs(vault);
	const db: Database = openReadyDb(join(vault, ".taku", "index.db"));

	let requestedUrl = "";
	let requestedModel = "";
	const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
		input: string | URL | Request,
		init?: RequestInit,
	) => {
		const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
		requestedUrl = urlStr;
		const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
		requestedModel = String(body.model ?? "");
		return new Response(`${JSON.stringify({ response: "Local reply" })}\n`, {
			headers: { "Content-Type": "application/x-ndjson" },
		});
	}) as typeof fetch);

	try {
		process.env.TAKU_VAULT_DIR = vault;
		delete process.env.TAKU_OLLAMA_URL;
		delete process.env.TAKU_OLLAMA_MODEL;

		const routing = saveAiRouting(vault, {});
		const updatedProviders = routing.providers.map((p) =>
			p.id === "ollama"
				? {
						...p,
						base_url: "http://127.0.0.1:21435",
						default_model: "gemma3:4b",
					}
				: p,
		);
		saveAiRouting(vault, { providers: updatedProviders });

		const cfg = resolveConfig();
		const app = new Hono();
		app.post("/api/ai/prompt", (c) => handleAiPrompt(c, cfg, db));

		const res = await app.request("/api/ai/prompt", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ prompt: "Summarize status", tier: "local" }),
		});
		expect(res.status).toBe(200);
		const sseText = await res.text();
		expect(requestedUrl).toBe("http://127.0.0.1:21435/api/generate");
		expect(requestedModel).toBe("gemma3:4b");
		expect(sseText).toContain("Local reply");
	} finally {
		fetchSpy.mockRestore();
		db.close();
		if (prevVaultDir === undefined) delete process.env.TAKU_VAULT_DIR;
		else process.env.TAKU_VAULT_DIR = prevVaultDir;
		if (prevOllamaUrl === undefined) delete process.env.TAKU_OLLAMA_URL;
		else process.env.TAKU_OLLAMA_URL = prevOllamaUrl;
		if (prevOllamaModel === undefined) delete process.env.TAKU_OLLAMA_MODEL;
		else process.env.TAKU_OLLAMA_MODEL = prevOllamaModel;
		rmSync(vault, { recursive: true, force: true });
	}
});

test("taku-cli launch-kit prints 4 channels and ai test exits 1 on failure (#73, #76)", () => {
	const vault = mkdtempSync(join(tmpdir(), "taku-cli-test-"));
	ensureVaultDirs(vault);
	const db: Database = openReadyDb(join(vault, ".taku", "index.db"));

	try {
		writeProject(vault, {
			slug: "cli-demo",
			title: "CLI Demo",
			status: "active",
			updated: "2027-01-02",
			summary: "CLI test project.",
			repo_path: "",
			repo_url: "",
			tech: ["bun"],
			latest_tag: "v0.1.0",
			body: "Notes",
		});
		db.close();

		const repoRoot = resolve(import.meta.dir, "../..");
		const cliPath = join(repoRoot, "scripts", "taku-cli.ts");

		const kitProc = Bun.spawnSync(["bun", "run", cliPath, "launch-kit", "cli-demo"], {
			cwd: repoRoot,
			env: { ...process.env, TAKU_VAULT_DIR: vault },
			stdout: "pipe",
			stderr: "pipe",
		});
		const kitOut = new TextDecoder().decode(kitProc.stdout);
		expect(kitProc.exitCode).toBe(0);
		expect(kitOut).toContain("(offline template, 0-quota)");
		expect(kitOut).toContain("=== LinkedIn ===");
		expect(kitOut).toContain("=== X Thread ===");
		expect(kitOut).toContain("=== Reddit ===");
		expect(kitOut).toContain("=== Changelog ===");

		// ai test against unreachable openai-compat (missing OPENAI_API_KEY) must exit 1
		const failEnv: Record<string, string | undefined> = {
			...process.env,
			TAKU_VAULT_DIR: vault,
		};
		delete failEnv.OPENAI_API_KEY;
		const aiFailProc = Bun.spawnSync(["bun", "run", cliPath, "ai", "test", "openai-compat"], {
			cwd: repoRoot,
			env: failEnv,
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(aiFailProc.exitCode).toBe(1);
	} finally {
		try {
			db.close();
		} catch {}
		rmSync(vault, { recursive: true, force: true });
	}
});

test("local Ollama stream sends think:false and closes cleanly on done:true (#72)", async () => {
	const vault = mkdtempSync(join(tmpdir(), "taku-ollama-stream-"));
	const { createApp } = await import("./app");
	const { defaultAiRouting } = await import("./ai-routing");
	ensureVaultDirs(vault);
	const db = openReadyDb(join(vault, ".taku", "taku.db"));

	const base = defaultAiRouting();
	const ollama = base.providers.find((p) => p.id === "ollama")!;
	saveAiRouting(vault, {
		providers: [{ ...ollama, default_model: "qwen3.5:4b" }],
	});

	let capturedBody: Record<string, unknown> = {};
	const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
		_input: RequestInfo | URL,
		init?: RequestInit,
	) => {
		capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
		const stream = new ReadableStream({
			start(controller) {
				const enc = new TextEncoder();
				controller.enqueue(enc.encode('{"response":"Hello ","done":false}\n'));
				controller.enqueue(enc.encode('{"response":"world","done":true}\n'));
				// Intentionally leave stream open after done:true to verify reader breaks cleanly without hanging.
			},
		});
		return new Response(stream, { status: 200 });
	}) as typeof fetch);

	try {
		const app = createApp(
			{
				...resolveConfig(),
				vaultPath: vault,
				dbPath: join(vault, ".taku", "taku.db"),
				configPath: join(vault, "taku.toml"),
				port: 0,
				devRoots: [],
				agyBin: "/nonexistent/agy",
			},
			db,
		);

		const res = await app.request("/api/ai/prompt", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ prompt: "Say hi", tier: "local" }),
		});
		expect(res.status).toBe(200);
		const sse = await res.text();
		expect(capturedBody.model).toBe("qwen3.5:4b");
		expect(capturedBody.think).toBe(false);
		expect(sse).toContain("Hello ");
		expect(sse).toContain("world");
		expect(sse).toContain("event: done");
	} finally {
		fetchSpy.mockRestore();
		db.close();
		rmSync(vault, { recursive: true, force: true });
	}
});
