import { describe, expect, test } from "bun:test";
import { lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureVaultDirs, projectFromMarkdown, renderProjectMarkdown } from "./vault.ts";

describe("vault project source round-trip & symlink safety (#67, #76)", () => {
	test("renderProjectMarkdown and projectFromMarkdown round-trip source field (#67)", () => {
		const manualMd = renderProjectMarkdown({
			slug: "manual-proj",
			title: "Manual Project",
			status: "active",
			updated: "2027-01-02",
			summary: "Created manually",
			repo_path: "/tmp/manual-proj",
			repo_url: "",
			tech: ["bun"],
			latest_tag: "",
			body: "Body copy",
			source: "manual",
		});
		expect(manualMd).toContain("source: manual");
		expect(projectFromMarkdown("manual-proj", manualMd).source).toBe("manual");

		const scanMd = renderProjectMarkdown({
			slug: "scan-proj",
			title: "Scan Project",
			status: "active",
			updated: "2027-01-02",
			summary: "Scanned",
			repo_path: "/tmp/scan-proj",
			repo_url: "",
			tech: ["rust"],
			latest_tag: "v0.1.0",
			body: "",
			source: "scan",
		});
		expect(scanMd).toContain("source: scan");
		expect(projectFromMarkdown("scan-proj", scanMd).source).toBe("scan");

		// Legacy markdown without source stays undefined
		const legacy = projectFromMarkdown("legacy", "---\ntitle: Legacy\nstatus: active\n---\n");
		expect(legacy.source).toBeUndefined();
	});

	test("ensureVaultDirs handles symlinked and dangling-symlink subdirectories without EEXIST (#76)", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-vault-symlink-"));
		const externalDir = mkdtempSync(join(tmpdir(), "taku-vault-ext-"));
		try {
			const linkedProjects = join(externalDir, "projects-real");
			mkdirSync(linkedProjects, { recursive: true });
			// Valid symlink to existing external dir
			symlinkSync(linkedProjects, join(dir, "projects"));
			// Dangling symlink on a leaf vault dir (existsSync is false, mkdirSync would throw EEXIST)
			symlinkSync(join(externalDir, "missing-daily-target"), join(dir, "daily"));

			expect(() => ensureVaultDirs(dir)).not.toThrow();
			expect(lstatSync(join(dir, "projects")).isSymbolicLink()).toBe(true);
			expect(lstatSync(join(dir, "daily")).isSymbolicLink()).toBe(true);
		} finally {
			rmSync(dir, { recursive: true, force: true });
			rmSync(externalDir, { recursive: true, force: true });
		}
	});
});
