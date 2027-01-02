import { Database } from "bun:sqlite";
import { describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveAiRouting } from "./ai-routing.ts";
import { openReadyDb } from "./db.ts";
import { generateMoodKit } from "./kit.ts";
import { readProjectGrounding } from "./projects.ts";
import { createTask } from "./tasks.ts";
import { buildContentRecord, ensureVaultDirs, writeContent, writeProject } from "./vault.ts";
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

	test("readProjectGrounding caps output <= 5000 chars and generateMoodKit falls back to used_ai: false (#73)", async () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-kit-grounding-"));
		const repoDir = join(dir, "repo");
		ensureVaultDirs(dir);
		mkdirSync(repoDir, { recursive: true });
		const db: Database = openReadyDb(join(dir, ".taku", "index.db"));

		try {
			writeFileSync(join(repoDir, "README.md"), `# Grounded App\n\n${"x".repeat(4000)}\n`);
			writeFileSync(join(repoDir, "CHANGELOG.md"), `## v1.0.0\n\n${"y".repeat(2500)}\n`);
			writeFileSync(
				join(repoDir, "package.json"),
				JSON.stringify({ name: "grounded-app", description: "z".repeat(2000) }),
			);

			writeProject(dir, {
				slug: "grounded-app",
				title: "Grounded App",
				status: "active",
				updated: "2027-01-02",
				summary: "Grounded project summary.",
				repo_path: repoDir,
				repo_url: "",
				tech: ["bun"],
				latest_tag: "v1.0.0",
				body: "Body",
			});

			const grounding = readProjectGrounding(dir, "grounded-app");
			expect(grounding).toContain("# Grounded App");
			expect(grounding).toContain("## README");
			expect(grounding.length).toBeLessThanOrEqual(5000);

			const cfg = {
				host: "127.0.0.1",
				port: 0,
				vaultPath: dir,
				dbPath: join(dir, ".taku", "index.db"),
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
			};

			// 1. Default instant policy -> skips AI and returns deterministic template (used_ai: false)
			const instantKit = await generateMoodKit(cfg, db, {
				thought: "shipped grounded kit",
				project: "grounded-app",
				mood: "ship-log",
			});
			expect(instantKit.used_ai).toBe(false);
			expect(instantKit.body).toContain("Grounded App");

			// 2. When use_ai: true and configured ollama endpoint is unreachable, falls back cleanly with used_ai: false
			const routing = saveAiRouting(dir, {});
			saveAiRouting(dir, {
				providers: routing.providers.map((p) =>
					p.id === "ollama" ? { ...p, base_url: "http://127.0.0.1:1" } : p,
				),
				matrix: {
					...routing.matrix,
					draft: { provider: "ollama", model: "qwen2.5:7b", hint: "test" },
				},
			});

			const offlineSpy = spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED"));
			try {
				const fallbackKit = await generateMoodKit(cfg, db, {
					thought: "shipped grounded kit",
					project: "grounded-app",
					mood: "ship-log",
					use_ai: true,
				});
				expect(fallbackKit.used_ai).toBe(false);
				expect(fallbackKit.body).toContain("Grounded App");
			} finally {
				offlineSpy.mockRestore();
			}

			// 3. When Ollama is reachable, prompt receives Project Grounding and returns used_ai: true
			let capturedPrompt = "";
			const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
				_input: string | URL | Request,
				init?: RequestInit,
			) => {
				const body = JSON.parse(String(init?.body ?? "{}")) as { prompt?: string };
				capturedPrompt = String(body.prompt ?? "");
				return Response.json({ response: "Grounded AI rewrite output." });
			}) as typeof fetch);
			try {
				saveAiRouting(dir, {
					providers: routing.providers.map((p) =>
						p.id === "ollama" ? { ...p, base_url: "http://127.0.0.1:21436" } : p,
					),
					matrix: {
						...routing.matrix,
						draft: { provider: "ollama", model: "qwen2.5:7b", hint: "test" },
					},
				});

				const aiKit = await generateMoodKit(cfg, db, {
					thought: "shipped grounded kit",
					project: "grounded-app",
					mood: "ship-log",
					use_ai: true,
				});
				expect(aiKit.used_ai).toBe(true);
				expect(aiKit.body).toBe("Grounded AI rewrite output.");
				expect(capturedPrompt).toContain("Project Grounding (grounded-app)");
				expect(capturedPrompt).toContain("## README");
			} finally {
				fetchSpy.mockRestore();
			}
		} finally {
			db.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
