import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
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
});
