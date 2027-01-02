import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReadyDb } from "./db.ts";
import { runVaultDoctor } from "./doctor.ts";
import { writeProject } from "./vault.ts";

describe("vault doctor", () => {
	test("checks vault dirs, duplicate projects, and sqlite index", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-doctor-"));
		const db = openReadyDb(join(dir, "index.db"));
		try {
			for (const d of ["projects", "content", "library", "decisions"]) {
				mkdirSync(join(dir, d), { recursive: true });
			}
			writeProject(dir, {
				slug: "alpha-1",
				title: "Alpha",
				status: "active",
				updated: "2027-01-01",
				summary: "",
				repo_path: "",
				repo_url: "",
				tech: [],
				latest_tag: "",
				body: "",
			});
			writeProject(dir, {
				slug: "alpha-2",
				title: "Alpha",
				status: "active",
				updated: "2027-01-01",
				summary: "",
				repo_path: "",
				repo_url: "",
				tech: [],
				latest_tag: "",
				body: "",
			});

			const report = runVaultDoctor(dir, db);
			expect(report.ok).toBe(true);
			const dup = report.checks.find((c) => c.id === "project-duplicates");
			expect(dup?.status).toBe("warn");
			const fts = report.checks.find((c) => c.id === "sqlite-fts5");
			expect(fts?.status).toBe("ok");
		} finally {
			db.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
