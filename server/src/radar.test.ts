import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReadyDb } from "./db.ts";
import { createOrUpdateProject } from "./projects.ts";
import {
	pruneStaleScannedProjects,
	scanRepoDir,
	upsertScannedProject,
} from "./radar.ts";
import { ensureVaultDirs, getProject, listProjects, writeProject } from "./vault.ts";

describe("radar scanning, title priority, upsert & pruning (#67, #68, #69)", () => {
	test("scanRepoDir follows strict title priority and excludes h1-h6 from summary (#69)", () => {
		const root = mkdtempSync(join(tmpdir(), "taku-radar-title-"));
		try {
			// 1. Markdown H1 wins over HTML h1 and package.json name, and h1-h6 HTML tags do not leak into summary
			const dirMd = join(root, "proj-md");
			mkdirSync(dirMd, { recursive: true });
			writeFileSync(
				join(dirMd, "package.json"),
				JSON.stringify({ name: "pkg-md-name", dependencies: { hono: "4.0.0" } }),
			);
			writeFileSync(
				join(dirMd, "README.md"),
				[
					"<h2>Subtitle Heading Should Not Leak</h2>",
					"<h1>HTML Title</h1>",
					"# Markdown Primary Title",
					"<h3>Another Heading</h3>",
					"A concise local-first tool for personal workflows.",
				].join("\n"),
			);
			const resMd = scanRepoDir(dirMd, "proj-md");
			expect(resMd).not.toBeNull();
			expect(resMd?.title).toBe("Markdown Primary Title");
			expect(resMd?.summary).toBe("A concise local-first tool for personal workflows.");

			// 2. HTML <h1> wins when no Markdown # H1 exists (## H2 must not become title)
			const dirHtml = join(root, "proj-html");
			mkdirSync(dirHtml, { recursive: true });
			writeFileSync(join(dirHtml, "package.json"), JSON.stringify({ name: "pkg-html-name" }));
			writeFileSync(
				join(dirHtml, "README.md"),
				[
					'<div align="center">',
					"<h1>HTML Centered Title</h1>",
					"</div>",
					"## Features",
					"<h6>Micro heading</h6>",
					"Runs locally without cloud dependencies.",
				].join("\n"),
			);
			const resHtml = scanRepoDir(dirHtml, "proj-html");
			expect(resHtml?.title).toBe("HTML Centered Title");
			expect(resHtml?.summary).toBe("Runs locally without cloud dependencies.");

			// 3. Manifest name (Cargo.toml / pyproject.toml / package.json) wins when no H1 exists
			const dirCargo = join(root, "proj-cargo");
			mkdirSync(dirCargo, { recursive: true });
			writeFileSync(
				join(dirCargo, "Cargo.toml"),
				'[package]\nname = "cargo-crate-name"\nversion = "0.1.0"\n',
			);
			writeFileSync(join(dirCargo, "README.md"), "## Only H2\nFast Rust CLI utility.\n");
			const resCargo = scanRepoDir(dirCargo, "proj-cargo");
			expect(resCargo?.title).toBe("cargo-crate-name");
			expect(resCargo?.summary).toBe("Fast Rust CLI utility.");

			const dirPy = join(root, "proj-py");
			mkdirSync(dirPy, { recursive: true });
			writeFileSync(
				join(dirPy, "pyproject.toml"),
				'[project]\nname = "py-project-name"\nversion = "0.1.0"\n',
			);
			const resPy = scanRepoDir(dirPy, "proj-py");
			expect(resPy?.title).toBe("py-project-name");

			// 4. Folder name fallback when no H1 and no manifest name
			const dirFolder = join(root, "folder-fallback-name");
			mkdirSync(join(dirFolder, ".git"), { recursive: true });
			writeFileSync(join(dirFolder, "README.md"), "## Section\nPlain git repository.\n");
			const resFolder = scanRepoDir(dirFolder, "folder-fallback-name");
			expect(resFolder?.title).toBe("folder-fallback-name");

			// 5. Multi-line HTML <h1 class="title"> does not leak attributes into summary (#69 Gate 2)
			const dirMultiH1 = join(root, "proj-multi-h1");
			mkdirSync(dirMultiH1, { recursive: true });
			writeFileSync(
				join(dirMultiH1, "README.md"),
				[
					"<h1",
					'  class="title">',
					"  Hero App",
					"</h1>",
					"",
					"Actual paragraph summary here.",
				].join("\n"),
			);
			const resMultiH1 = scanRepoDir(dirMultiH1, "proj-multi-h1");
			expect(resMultiH1?.title).toBe("Hero App");
			expect(resMultiH1?.summary).toBe("Actual paragraph summary here.");
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});

	test("upsertScannedProject preserves manual projects and createOrUpdateProject auto-scans repo_path (#67)", () => {
		const vault = mkdtempSync(join(tmpdir(), "taku-radar-vault-"));
		const devRoot = mkdtempSync(join(tmpdir(), "taku-radar-dev-"));
		ensureVaultDirs(vault);
		const db: Database = openReadyDb(join(vault, ".taku", "index.db"));

		try {
			const manualDir = join(devRoot, "my-app");
			mkdirSync(manualDir, { recursive: true });
			writeFileSync(
				join(manualDir, "package.json"),
				JSON.stringify({ name: "my-app", dependencies: { svelte: "^5.0.0" } }),
			);
			writeFileSync(join(manualDir, "README.md"), "# Scanned Title\nAuto-detected summary text.\n");

			// Manual project created via createOrUpdateProject auto-populates blank fields from repo_path
			const created = createOrUpdateProject(vault, db, "", {
				title: "My Handcrafted Title",
				repo_path: manualDir,
				repo_url: "https://github.com/example/my-app",
				tags: ["featured"],
				pinned: true,
			});
			expect(created.source).toBe("manual");
			expect(created.summary).toBe("Auto-detected summary text.");
			expect(created.tech).toContain("svelte");

			// Subsequent radar scan with matching repo_path must NOT clobber user-authored manual fields
			const updated = upsertScannedProject(vault, db, {
				slug: "my-app-renamed",
				title: "Overwrite Attempt",
				summary: "New scanned summary",
				repo_path: manualDir,
				tech: ["typescript"],
				latest_tag: "v1.2.0",
				recent_commits: ["abc123 init"],
			});
			expect(updated.source).toBe("manual");
			expect(updated.slug).toBe(created.slug);
			expect(updated.title).toBe("My Handcrafted Title");
			expect(updated.summary).toBe("Auto-detected summary text.");
			expect(updated.repo_url).toBe("https://github.com/example/my-app");
			expect(updated.tags).toEqual(["featured"]);
			expect(updated.pinned).toBe(true);
			expect(updated.latest_tag).toBe("v1.2.0");

			// Unrelated manual project with same slug but different repo_path must not be overwritten
			const otherDir = join(devRoot, "other-dir");
			mkdirSync(otherDir, { recursive: true });
			writeProject(vault, {
				slug: "shared-name",
				title: "Existing Manual",
				status: "active",
				updated: "2027-01-01",
				summary: "Manual summary",
				repo_path: otherDir,
				repo_url: "",
				tech: ["go"],
				latest_tag: "",
				body: "Manual body",
				source: "manual",
			});
			const thirdDir = join(devRoot, "shared-name");
			mkdirSync(thirdDir, { recursive: true });
			const disambiguated = upsertScannedProject(vault, db, {
				slug: "shared-name",
				title: "Scanned Shared",
				summary: "Scanned summary",
				repo_path: thirdDir,
				tech: ["rust"],
				latest_tag: "",
				recent_commits: [],
			});
			expect(disambiguated.slug).toBe("shared-name-2");
			expect(disambiguated.source).toBe("scan");
			expect(getProject(vault, "shared-name")?.title).toBe("Existing Manual");
		} finally {
			db.close();
			rmSync(vault, { recursive: true, force: true });
			rmSync(devRoot, { recursive: true, force: true });
		}
	});

	test("pruneStaleScannedProjects prunes missing/out-of-root scan cards while preserving manual cards (#68)", () => {
		const vault = mkdtempSync(join(tmpdir(), "taku-prune-vault-"));
		const activeRoot = mkdtempSync(join(tmpdir(), "taku-prune-active-"));
		const oldRoot = mkdtempSync(join(tmpdir(), "taku-prune-old-"));
		ensureVaultDirs(vault);
		const db: Database = openReadyDb(join(vault, ".taku", "index.db"));

		try {
			const validScanDir = join(activeRoot, "valid-scan");
			const outOfRootScanDir = join(oldRoot, "moved-scan");
			const missingScanDir = join(activeRoot, "deleted-scan");
			const missingManualDir = join(oldRoot, "manual-gone");
			mkdirSync(validScanDir, { recursive: true });
			mkdirSync(outOfRootScanDir, { recursive: true });

			upsertScannedProject(vault, db, {
				slug: "valid-scan",
				title: "Valid Scan",
				summary: "Still here",
				repo_path: validScanDir,
				tech: ["bun"],
				latest_tag: "",
				recent_commits: [],
			});
			upsertScannedProject(vault, db, {
				slug: "moved-scan",
				title: "Moved Scan",
				summary: "Out of root",
				repo_path: outOfRootScanDir,
				tech: ["bun"],
				latest_tag: "",
				recent_commits: [],
			});
			upsertScannedProject(vault, db, {
				slug: "deleted-scan",
				title: "Deleted Scan",
				summary: "Missing on disk",
				repo_path: missingScanDir,
				tech: ["bun"],
				latest_tag: "",
				recent_commits: [],
			});
			createOrUpdateProject(vault, db, "manual-keep", {
				title: "Manual Keep",
				repo_path: missingManualDir,
				source: "manual",
			});

			const pruned = pruneStaleScannedProjects(vault, db, [activeRoot]);
			expect(pruned.sort()).toEqual(["deleted-scan", "moved-scan"]);

			const remaining = listProjects(vault).map((p) => p.slug).sort();
			expect(remaining).toEqual(["manual-keep", "valid-scan"]);
		} finally {
			db.close();
			rmSync(vault, { recursive: true, force: true });
			rmSync(activeRoot, { recursive: true, force: true });
			rmSync(oldRoot, { recursive: true, force: true });
		}
	});
});
