import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	defaultAiRouting,
	loadAiRouting,
	resolveRouteForTask,
	saveAiRouting,
} from "./ai-routing.ts";

describe("ai-routing", () => {
	test("loads defaults, saves/reloads policy, and resolves hot-swap & thresholds", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-routing-"));
		try {
			const defaults = loadAiRouting(dir);
			expect(defaults.active_provider).toBe("instant");
			expect(defaults.thresholds.max_local_chars).toBe(12000);

			const saved = saveAiRouting(dir, {
				active_provider: "mlx-serve",
				active_model: "qwen2.5-coder:7b",
				thresholds: {
					max_local_chars: 5000,
					auto_escalate_to_pro: true,
					daily_pro_calls_cap: 15,
				},
			});
			expect(saved.active_provider).toBe("mlx-serve");
			const reloaded = loadAiRouting(dir);
			expect(reloaded.active_provider).toBe("mlx-serve");
			expect(reloaded.thresholds.max_local_chars).toBe(5000);

			const hotSwapped = resolveRouteForTask(reloaded, "draft", 1000, true);
			expect(hotSwapped.provider).toBe("mlx-serve");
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
});
