import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createVaultBackupSnapshot, getOnboardingStatus } from "./onboarding.ts";

describe("onboarding & versioned backups", () => {
	test("reports readiness with fallbacks and writes backup manifest", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-onboard-"));
		try {
			const cfg = join(dir, "taku.toml");
			writeFileSync(cfg, '[studio]\nname = "Taku"\n', "utf8");
			mkdirSync(join(dir, "projects"), { recursive: true });
			writeFileSync(join(dir, "projects", "demo.md"), "# Demo\n", "utf8");

			const status = getOnboardingStatus(dir, cfg);
			expect(status.steps.length).toBeGreaterThanOrEqual(5);
			expect(status.steps.every((s) => Boolean(s.fallback))).toBe(true);

			const snap = createVaultBackupSnapshot(dir);
			expect(snap.ok).toBe(true);
			expect(snap.schema_version).toBe(1);
			expect(snap.file_count).toBeGreaterThanOrEqual(2);
			expect(existsSync(snap.snapshot_path)).toBe(true);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
