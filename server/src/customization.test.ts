import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportPortableConfig, lintWithPack, PROSE_LINT_PACKS } from "./customization.ts";

describe("customization packs & portable export", () => {
	test("lints text with rule packs and exports redacted config", () => {
		expect(PROSE_LINT_PACKS.length).toBe(3);

		const bad = lintWithPack("This game-changer is revolutionary.", "strict-devlog");
		expect(bad.passed).toBe(false);
		expect(bad.issues.length).toBeGreaterThanOrEqual(2);

		const good = lintWithPack("Cut build time from 9s to 4s. Verified locally.", "strict-devlog");
		expect(good.passed).toBe(true);

		const dir = mkdtempSync(join(tmpdir(), "taku-custom-"));
		try {
			const cfgPath = join(dir, "taku.toml");
			writeFileSync(cfgPath, '[studio]\nname = "Demo"\n', "utf8");
			const bundle = exportPortableConfig(cfgPath, dir);
			expect(bundle.tones.length).toBeGreaterThanOrEqual(5);
			expect(bundle.lint_packs).toContain("hn-dry");
			expect(JSON.stringify(bundle)).not.toContain("secret-value");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
