import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReadyDb } from "./db.ts";
import { createTask } from "./tasks.ts";
import { buildContentRecord, writeContent, writeProject } from "./vault.ts";
import {
	analyzeLogRootCause,
	buildCampaignBundle,
	buildLaunchKit,
	buildMorningTriage,
	draftAutoAdr,
} from "./workflows.ts";

describe("workflows", () => {
	test("builds launch kit, auto-ADR, log analysis, morning triage, and campaign bundle", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-workflows-"));
		const db: Database = openReadyDb(join(dir, "index.db"));
		try {
			writeProject(dir, {
				slug: "demo-app",
				title: "Demo App",
				status: "active",
				updated: "2027-01-01",
				summary: "Fast local workbench.",
				repo_path: "",
				repo_url: "",
				tech: ["TypeScript"],
				latest_tag: "v0.1.0",
				body: "Notes",
			});
			writeContent(
				dir,
				buildContentRecord("launch-post", {
					platform: "linkedin",
					title: "Launch",
					status: "draft",
					project: "demo-app",
					body: "Shipped v0.1.0.",
				}),
			);
			createTask(dir, { title: "Record 30s demo", priority: "high", project: "demo-app" });

			const kit = buildLaunchKit(dir, "demo-app", ["feat: add routing", "fix: save bug"]);
			expect(kit.commits.length).toBe(2);
			expect(kit.linkedin).toContain("feat: add routing");
			expect(kit.x_thread.length).toBe(3);

			const adr = draftAutoAdr(dir, "demo-app", "Use SQLite FTS5", "Zero external deps.", true);
			expect(adr.saved?.slug).toBeDefined();
			expect(adr.markdown).toContain("## Context");

			const analysis = analyzeLogRootCause([
				{
					ts: new Date().toISOString(),
					level: "error",
					source: "labs",
					task: "d2",
					msg: "d2 failed",
					error: "syntax error line 4",
				},
			]);
			expect(analysis.error_count).toBe(1);
			expect(analysis.top_source).toBe("labs:d2");

			const triage = buildMorningTriage(
				{
					host: "127.0.0.1",
					port: 0,
					vaultPath: dir,
					dbPath: join(dir, "index.db"),
					configPath: join(dir, "taku.toml"),
					corsOrigin: "http://localhost:5173",
					devRoots: [],
					ignoreDirs: [],
					enableReminders: false,
					kirokuEnabled: false,
					kirokuDbPath: "",
					brandKitPath: "",
					siteRoot: "",
					agyBin: "agy",
				},
				db,
			);
			expect(triage.top_three.length).toBeLessThanOrEqual(3);
			expect(triage.top_three.some((t) => t.title === "Record 30s demo")).toBe(true);

			const bundle = buildCampaignBundle(dir, "demo-app");
			expect(bundle.filename).toBe("demo-app-campaign.md");
			expect(bundle.counts.drafts).toBe(1);
			expect(bundle.counts.decisions).toBe(1);
			expect(bundle.counts.tasks).toBe(1);
		} finally {
			db.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
