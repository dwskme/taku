import { describe, expect, spyOn, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	defaultAiProviders,
	defaultAiRouting,
	discoverProviderModels,
	loadAiRouting,
	resolveRouteForTask,
	saveAiRouting,
	testProviderCompletion,
} from "./ai-routing.ts";

describe("ai-routing workbench", () => {
	test("loads defaults, persists custom providers, and resolves hot-swap & thresholds", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-routing-"));
		try {
			const defaults = loadAiRouting(dir);
			expect(defaults.active_provider).toBe("instant");
			expect(defaults.providers.some((p) => p.id === "ollama")).toBe(true);
			expect(defaults.providers.some((p) => p.id === "lmstudio")).toBe(true);

			const saved = saveAiRouting(dir, {
				active_provider: "openrouter",
				active_model: "anthropic/claude-3.5-haiku",
				providers: [
					...defaults.providers,
					{
						id: "openrouter",
						name: "OpenRouter",
						kind: "openai-compat",
						base_url: "https://openrouter.ai/api/v1",
						default_model: "anthropic/claude-3.5-haiku",
						api_key_env: "OPENROUTER_TEST_MISSING_KEY",
						temperature: 0.3,
						max_tokens: 1024,
						timeout_ms: 15000,
						enabled: true,
					},
				],
				thresholds: {
					max_local_chars: 5000,
					auto_escalate_to_pro: true,
					daily_pro_calls_cap: 15,
				},
			});
			expect(saved.providers.some((p) => p.id === "openrouter")).toBe(true);

			const reloaded = loadAiRouting(dir);
			expect(reloaded.active_provider).toBe("openrouter");
			expect(reloaded.providers.find((p) => p.id === "openrouter")?.base_url).toBe(
				"https://openrouter.ai/api/v1",
			);

			const hotSwapped = resolveRouteForTask(reloaded, "draft", 1000, true);
			expect(hotSwapped.provider).toBe("openrouter");
			expect(hotSwapped.escalated).toBe(false);

			const escalated = resolveRouteForTask(reloaded, "draft", 8000, false);
			expect(escalated.provider).toBe("agy");
			expect(escalated.escalated).toBe(true);

			const unchanged = resolveRouteForTask(defaultAiRouting(), "draft", 20000, false);
			expect(unchanged.escalated).toBe(false);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("builtin test succeeds immediately and missing env key fails gracefully", async () => {
		const defaults = defaultAiRouting();
		const instant = defaults.providers.find((p) => p.id === "instant")!;
		const okRes = await testProviderCompletion(instant);
		expect(okRes.ok).toBe(true);
		expect(okRes.reply_preview).toContain("OK");

		const missingKey = await discoverProviderModels({
			id: "custom-remote",
			name: "Custom Remote",
			kind: "openai-compat",
			base_url: "https://example.invalid/v1",
			default_model: "gpt-4o-mini",
			api_key_env: "TAKU_DEFINITELY_UNSET_API_KEY_999",
			temperature: 0.4,
			max_tokens: 1024,
			timeout_ms: 1000,
			enabled: true,
		});
		expect(missingKey.ok).toBe(false);
		expect(missingKey.detail).toContain("TAKU_DEFINITELY_UNSET_API_KEY_999");
	});

	test("clean-setup defaults disable MLX servers and route diagram/video_script to ollama (#72)", () => {
		const providers = defaultAiProviders();
		expect(providers.find((p) => p.id === "mlx-serve")?.enabled).toBe(false);
		expect(providers.find((p) => p.id === "rapid-mlx")?.enabled).toBe(false);

		const policy = defaultAiRouting();
		expect(policy.matrix.diagram.provider).toBe("ollama");
		expect(policy.matrix.video_script.provider).toBe("ollama");
	});

	test("testProviderCompletion applies { model, base_url } override and surfaces Ollama 404 available models (#72)", async () => {
		let seenUrl = "";
		let seenModel = "";
		const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
			input: string | URL | Request,
			init?: RequestInit,
		) => {
			const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
			seenUrl = urlStr;
			if (urlStr.endsWith("/api/tags")) {
				return Response.json({
					models: [{ name: "llama3.2:latest" }, { name: "qwen2.5:7b" }],
				});
			}
			if (urlStr.endsWith("/api/generate")) {
				const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
				seenModel = String(body.model ?? "");
				if (seenModel === "missing-model:latest") {
					return new Response("model not found", { status: 404 });
				}
				return Response.json({ response: `OK from ${seenModel}` });
			}
			return new Response("Not Found", { status: 404 });
		}) as typeof fetch);

		try {
			const ollama = defaultAiProviders().find((p) => p.id === "ollama")!;
			const overrideUrl = "http://127.0.0.1:21434";

			const okRes = await testProviderCompletion(ollama, "Reply with OK", {
				model: "llama3.2:latest",
				base_url: overrideUrl,
			});
			expect(okRes.ok).toBe(true);
			expect(seenUrl).toBe("http://127.0.0.1:21434/api/generate");
			expect(seenModel).toBe("llama3.2:latest");
			expect(okRes.reply_preview).toContain("llama3.2:latest");

			const notFoundRes = await testProviderCompletion(ollama, "Reply with OK", {
				model: "missing-model:latest",
				base_url: overrideUrl,
			});
			expect(notFoundRes.ok).toBe(false);
			expect(notFoundRes.error).toContain("model not installed; available:");
			expect(notFoundRes.error).toContain("llama3.2:latest");
			expect(notFoundRes.error).toContain("qwen2.5:7b");
		} finally {
			fetchSpy.mockRestore();
		}
	});

	test("agy completion probe supports TAKU_AGY_BIN fake script and structured failure (#76)", async () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-agy-probe-"));
		const prevAgy = process.env.TAKU_AGY_BIN;
		const agyProfile = defaultAiProviders().find((p) => p.id === "agy")!;

		try {
			// 1. Success via fake TAKU_AGY_BIN verifying -p "Reply OK"
			const okScript = join(dir, "agy-ok.sh");
			writeFileSync(
				okScript,
				'#!/bin/sh\nif [ "$1" = "-p" ] && [ "$2" = "Reply OK" ]; then\n  echo "OK from fake agy"\n  exit 0\nfi\nexit 2\n',
				"utf8",
			);
			chmodSync(okScript, 0o755);
			process.env.TAKU_AGY_BIN = okScript;

			const okRes = await testProviderCompletion(agyProfile);
			expect(okRes.ok).toBe(true);
			expect(okRes.reply_preview).toContain("OK from fake agy");

			// 2. Non-zero exit yields structured failure
			const failScript = join(dir, "agy-fail.sh");
			writeFileSync(failScript, '#!/bin/sh\necho "auth expired" >&2\nexit 1\n', "utf8");
			chmodSync(failScript, 0o755);
			process.env.TAKU_AGY_BIN = failScript;

			const failRes = await testProviderCompletion(agyProfile);
			expect(failRes.ok).toBe(false);
			expect(failRes.error).toContain("auth expired");

			// 3. Empty stdout yields structured failure
			const emptyScript = join(dir, "agy-empty.sh");
			writeFileSync(emptyScript, "#!/bin/sh\nexit 0\n", "utf8");
			chmodSync(emptyScript, 0o755);
			process.env.TAKU_AGY_BIN = emptyScript;

			const emptyRes = await testProviderCompletion(agyProfile);
			expect(emptyRes.ok).toBe(false);
			expect(emptyRes.error).toContain("empty output");
		} finally {
			if (prevAgy === undefined) delete process.env.TAKU_AGY_BIN;
			else process.env.TAKU_AGY_BIN = prevAgy;
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("changing ollama.default_model syncs route matrix rows pointing to previous default (#72)", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-routing-sync-"));
		try {
			const base = loadAiRouting(dir);
			const ollama = base.providers.find((p) => p.id === "ollama")!;
			const updated = saveAiRouting(dir, {
				providers: [{ ...ollama, default_model: "qwen3.5:4b" }],
			});
			expect(updated.matrix.draft.model).toBe("qwen3.5:4b");
			expect(updated.matrix.diagram.model).toBe("qwen3.5:4b");
			expect(updated.matrix.video_script.model).toBe("qwen3.5:4b");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
