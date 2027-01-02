#!/usr/bin/env bun
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const rootDir = resolve(import.meta.dir, "..");
const serverEntry = join(rootDir, "server", "src", "index.ts");
const mcpEntry = join(rootDir, "server", "src", "mcp.ts");
const port = Number(process.env.TAKU_E2E_PORT || "4199");
const baseUrl = `http://127.0.0.1:${port}`;
const origin = "http://localhost:5173";

function assert(cond: unknown, msg: string): asserts cond {
	if (!cond) throw new Error(`E2E assertion failed: ${msg}`);
}

async function waitForHealth(timeoutMs = 15_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(`${baseUrl}/api/health`);
			if (res.ok) return;
		} catch {}
		await Bun.sleep(150);
	}
	throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

async function runHttpSmoke(vaultDir: string) {
	const configPath = join(vaultDir, "taku.toml");
	const server = Bun.spawn(["bun", serverEntry], {
		cwd: rootDir,
		env: {
			...process.env,
			TAKU_CONFIG_PATH: configPath,
			TAKU_VAULT_PATH: vaultDir,
			TAKU_PORT: String(port),
			TAKU_DEV_ROOTS: vaultDir,
			TAKU_KIROKU_DB: join(vaultDir, "missing-kiroku.db"),
			TAKU_ENABLE_REMINDERS: "false",
		},
		stdout: "pipe",
		stderr: "pipe",
	});

	try {
		await waitForHealth();
		let passed = 0;
		const check = (name: string) => {
			passed += 1;
			console.log(`  [ok] ${name}`);
		};

		// 1. GET /api/health + CORS header
		const hRes = await fetch(`${baseUrl}/api/health`, { headers: { Origin: origin } });
		assert(hRes.status === 200, `health status ${hRes.status}`);
		assert(hRes.headers.get("access-control-allow-origin") === origin, "health CORS origin");
		const health = (await hRes.json()) as { ok: boolean; engine: string };
		assert(health.ok && health.engine === "bun", `health payload: ${JSON.stringify(health)}`);
		check("GET /api/health + CORS (engine=bun)");

		// 2. OPTIONS CORS preflight on POST/PUT/DELETE routes
		for (const path of ["/api/demo/seed", "/api/content", "/api/projects/taku", "/api/settings"]) {
			const pre = await fetch(`${baseUrl}${path}`, {
				method: "OPTIONS",
				headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
			});
			assert(pre.status === 204, `preflight ${path} status ${pre.status}`);
			assert(pre.headers.get("access-control-allow-origin") === origin, `preflight ${path} CORS`);
		}
		check("OPTIONS CORS preflight on POST/PUT/DELETE routes");

		// 3. POST /api/demo/seed (and non-destructive idempotency)
		const seedRes = await fetch(`${baseUrl}/api/demo/seed`, {
			method: "POST",
			headers: { Origin: origin },
		});
		assert(seedRes.status === 200, `seed status ${seedRes.status}`);
		const seed = (await seedRes.json()) as { ok: boolean; seeded: number };
		assert(seed.ok && seed.seeded >= 8, `seeded count ${seed.seeded}`);
		const seed2 = (await (await fetch(`${baseUrl}/api/demo/seed`, { method: "POST" })).json()) as {
			ok: boolean;
			seeded: number;
		};
		assert(seed2.ok && seed2.seeded === 0, `idempotent re-seed expected 0, got ${seed2.seeded}`);
		check(`POST /api/demo/seed (seeded=${seed.seeded}, idempotent=0)`);

		// 4. GET /api/daily + POST/PUT/DELETE /api/daily/focus
		const daily = (await (await fetch(`${baseUrl}/api/daily`)).json()) as {
			backlog_items: { text: string; done: boolean }[];
		};
		assert(daily.backlog_items.length >= 3, "daily seeded backlog_items");
		const focus = (await (
			await fetch(`${baseUrl}/api/daily/focus`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text: "Verify E2E live TCP" }),
			})
		).json()) as { backlog_items: { text: string; done: boolean }[] };
		assert(
			focus.backlog_items.some((i) => i.text === "Verify E2E live TCP" && !i.done),
			"daily focus add",
		);
		const focusEdited = (await (
			await fetch(`${baseUrl}/api/daily/focus`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text: "Verify E2E live TCP", new_text: "Verify E2E edited", done: true }),
			})
		).json()) as { backlog_items: { text: string; done: boolean }[] };
		assert(
			focusEdited.backlog_items.some((i) => i.text === "Verify E2E edited" && i.done),
			"daily focus edit",
		);
		const focusDeleted = (await (
			await fetch(`${baseUrl}/api/daily/focus`, {
				method: "DELETE",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text: "Verify E2E edited" }),
			})
		).json()) as { backlog_items: { text: string; done: boolean }[] };
		assert(
			!focusDeleted.backlog_items.some((i) => i.text === "Verify E2E edited"),
			"daily focus delete",
		);
		check("GET /api/daily + POST/PUT/DELETE /api/daily/focus");

		// 5. GET /api/projects
		const projects = (await (await fetch(`${baseUrl}/api/projects`)).json()) as { slug: string }[];
		assert(projects.length >= 2, `projects len ${projects.length}`);
		check(`GET /api/projects (${projects.length})`);

		// 6. GET /api/content + POST + DELETE /api/content/:id (Fast Autopilot)
		const content = (await (await fetch(`${baseUrl}/api/content`)).json()) as { id: string }[];
		assert(content.length >= 2, `content len ${content.length}`);
		const created = (await (
			await fetch(`${baseUrl}/api/content`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					slug: "e2e-note",
					title: "E2E Live Draft",
					platform: "blog",
					status: "draft",
					body: "Live TCP verification body.",
				}),
			})
		).json()) as { id: string };
		assert(created.id === "blog--e2e-note", `created id ${created.id}`);
		const delRes = await fetch(`${baseUrl}/api/content/${created.id}`, { method: "DELETE" });
		assert(delRes.status === 200, `delete content status ${delRes.status}`);
		check("GET /api/content + POST + DELETE /api/content/:id");

		// 7. GET /api/search?q=taku
		const search = (await (await fetch(`${baseUrl}/api/search?q=taku`)).json()) as {
			hits: unknown[];
		};
		assert(search.hits.length >= 1, "search hits >= 1");
		check(`GET /api/search?q=taku (${search.hits.length} hits)`);

		// 8. GET /api/approvals
		const approvals = (await (await fetch(`${baseUrl}/api/approvals`)).json()) as {
			status: string;
		}[];
		assert(approvals.some((a) => a.status === "pending"), "pending approval seeded");
		check(`GET /api/approvals (${approvals.length})`);

		// 9. GET /api/tools/status + POST /api/tools/:name/install allowlist
		const tools = (await (await fetch(`${baseUrl}/api/tools/status`)).json()) as {
			name: string;
			install_cmd?: string;
		}[];
		assert(tools.length >= 12, `tools len ${tools.length}`);
		assert(tools.some((t) => t.name === "hl") && tools.some((t) => t.name === "lnav"), "hl & lnav in tools");
		assert(tools.every((t) => Boolean(t.install_cmd)), "tools have install_cmd");
		const badInstall = await fetch(`${baseUrl}/api/tools/rm-rf/install`, { method: "POST" });
		assert(badInstall.status === 400, `bad tool install status ${badInstall.status}`);
		check(`GET /api/tools/status (${tools.length} tools incl. hl/lnav) + install allowlist`);

		// 10. GET /api/decisions
		const decisions = (await (await fetch(`${baseUrl}/api/decisions`)).json()) as unknown[];
		assert(decisions.length >= 1, "decisions >= 1");
		check(`GET /api/decisions (${decisions.length})`);

		// 11. GET /api/media + GET /api/media/file/taku/architecture.svg
		const media = (await (await fetch(`${baseUrl}/api/media`)).json()) as unknown[];
		assert(media.length >= 3, `media len ${media.length}`);
		const svgRes = await fetch(`${baseUrl}/api/media/file/taku/architecture.svg`);
		assert(svgRes.status === 200, `svg status ${svgRes.status}`);
		assert(
			(svgRes.headers.get("content-type") ?? "").includes("image/svg+xml"),
			"svg content-type",
		);
		const svgBody = await svgRes.text();
		assert(svgBody.includes("<svg"), "svg body");
		check("GET /api/media + GET /api/media/file/taku/architecture.svg");

		// 11b. DELETE /api/decisions/:slug + DELETE /api/media/file/:project/:filename + traversal 400
		const delTrav = await fetch(`${baseUrl}/api/media/file/taku/..%2Fsecret.txt`, { method: "DELETE" });
		assert(delTrav.status === 400, `traversal delete status ${delTrav.status}`);
		const tmpDec = (await (
			await fetch(`${baseUrl}/api/decisions`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: "Temp E2E ADR", project: "taku", chosen: "A", body: "test" }),
			})
		).json()) as { slug: string };
		const delDec = await fetch(`${baseUrl}/api/decisions/${encodeURIComponent(tmpDec.slug)}`, {
			method: "DELETE",
		});
		assert(delDec.status === 200, `delete decision status ${delDec.status}`);
		check("DELETE /api/decisions/:slug + media traversal 400");

		// 12. POST /api/hooks/investor-demo + GET /api/jobs
		const hookRes = await fetch(`${baseUrl}/api/hooks/investor-demo`, { method: "POST" });
		assert(hookRes.status === 200, `hook status ${hookRes.status}`);
		const jobs = (await (await fetch(`${baseUrl}/api/jobs`)).json()) as { job_name: string }[];
		assert(jobs.some((j) => j.job_name === "investor-demo"), "job logged");
		check("POST /api/hooks/investor-demo + GET /api/jobs");

		// 13. GET /api/kiroku
		const kiroku = (await (await fetch(`${baseUrl}/api/kiroku`)).json()) as {
			available: boolean;
			items: unknown[];
		};
		assert(kiroku.available === false && Array.isArray(kiroku.items), "kiroku graceful fallback");
		check("GET /api/kiroku");

		// 14. GET/PUT /api/settings (taku.toml)
		const getSettings = (await (await fetch(`${baseUrl}/api/settings`)).json()) as {
			settings: { studio: { name: string } };
		};
		assert(getSettings.settings.studio.name === "Taku", "default settings name");
		const putSettings = (await (
			await fetch(`${baseUrl}/api/settings`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					studio: { name: "Taku E2E" },
					profile: { name: "E2E Builder", blog_domain: "e2e.example.dev" },
				}),
			})
		).json()) as { ok: boolean; settings: { studio: { name: string }; profile: { name: string } } };
		assert(
			putSettings.ok &&
				putSettings.settings.studio.name === "Taku E2E" &&
				putSettings.settings.profile.name === "E2E Builder",
			"put settings",
		);
		const profRes = (await (await fetch(`${baseUrl}/api/profile`)).json()) as {
			profile: { name: string; blog_domain: string };
			personas: Array<{ id: string }>;
		};
		assert(
			profRes.profile.name === "E2E Builder" &&
				profRes.profile.blog_domain === "e2e.example.dev" &&
				profRes.personas.length >= 1,
			"get profile",
		);
		check("GET/PUT /api/settings + GET /api/profile (taku.toml)");

		// 14b. GET /api/mcp/catalog + POST /api/reindex
		const catRes = (await (await fetch(`${baseUrl}/api/mcp/catalog`)).json()) as {
			counts: { tools: number; playbooks: number };
		};
		assert(catRes.counts.tools === 28 && catRes.counts.playbooks === 4, "mcp catalog counts");
		const reidxRes = (await (
			await fetch(`${baseUrl}/api/reindex`, { method: "POST" })
		).json()) as { ok: boolean; indexed: number };
		assert(reidxRes.ok && typeof reidxRes.indexed === "number", "reindex ok");
		check("GET /api/mcp/catalog (28/4) + POST /api/reindex");

		// 15. GET /api/events (SSE connected)
		const ac = new AbortController();
		const sseRes = await fetch(`${baseUrl}/api/events`, { signal: ac.signal });
		assert(sseRes.status === 200, `events status ${sseRes.status}`);
		assert((sseRes.headers.get("content-type") ?? "").includes("text/event-stream"), "SSE content-type");
		const reader = sseRes.body?.getReader();
		assert(reader, "SSE reader");
		const firstChunk = await reader.read();
		const sseText = new TextDecoder().decode(firstChunk.value);
		assert(sseText.includes("event: connected"), `SSE connected event: ${sseText}`);
		ac.abort();
		check("GET /api/events SSE stream");

		// 16. POST /api/ai/prompt validation
		const aiBad = await fetch(`${baseUrl}/api/ai/prompt`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ prompt: "" }),
		});
		assert(aiBad.status === 400, `ai/prompt empty validation status ${aiBad.status}`);
		check("POST /api/ai/prompt validation");

		// 17. GET/PUT/DELETE /api/library CRUD + FTS5
		const putNote = (await (
			await fetch(`${baseUrl}/api/library/e2e-architecture-note`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title: "E2E Architecture Note",
					tags: ["architecture", "fts5"],
					body: "Local-first Markdown note indexed in SQLite FTS5.",
				}),
			})
		).json()) as { slug: string; path: string };
		assert(putNote.slug === "e2e-architecture-note", `library put slug ${putNote.slug}`);
		const listNotes = (await (await fetch(`${baseUrl}/api/library`)).json()) as { slug: string }[];
		assert(listNotes.some((n) => n.slug === "e2e-architecture-note"), "library list contains note");
		const getNote = (await (
			await fetch(`${baseUrl}/api/library/e2e-architecture-note`)
		).json()) as { title: string; tags: string[] };
		assert(getNote.title === "E2E Architecture Note" && getNote.tags.includes("fts5"), "library get");
		const delNote = await fetch(`${baseUrl}/api/library/e2e-architecture-note`, {
			method: "DELETE",
		});
		assert(delNote.status === 200, `library delete status ${delNote.status}`);
		check("GET/PUT/DELETE /api/library CRUD");

		// 18. GET /api/plugins (built-ins + vault taku-plugin.json)
		const pluginDir = join(vaultDir, "plugins", "demo-app");
		mkdirSync(pluginDir, { recursive: true });
		writeFileSync(
			join(pluginDir, "taku-plugin.json"),
			JSON.stringify({
				id: "demo-app",
				name: "Demo Local App",
				version: "0.1.0",
				kind: "hybrid",
				description: "Test manifest plugin",
			}),
			"utf8",
		);
		const pluginsRes = (await (await fetch(`${baseUrl}/api/plugins`)).json()) as {
			plugins: { id: string; source: string }[];
			mcp_config_snippet: { mcpServers?: { taku?: unknown } };
		};
		assert(pluginsRes.plugins.some((p) => p.id === "taku-mcp"), "builtin taku-mcp plugin");
		assert(pluginsRes.plugins.some((p) => p.id === "demo-app" && p.source === "vault"), "vault plugin");
		assert(Boolean(pluginsRes.mcp_config_snippet?.mcpServers?.taku), "mcp_config_snippet");
		check(`GET /api/plugins (${pluginsRes.plugins.length} plugins)`);

		// 19. GET /api/github/repo & /api/github/issues graceful fallback on non-git dir
		const ghRepo = (await (
			await fetch(`${baseUrl}/api/github/repo?path=${encodeURIComponent(vaultDir)}`)
		).json()) as { available: boolean; reason?: string };
		assert(ghRepo.available === false && Boolean(ghRepo.reason), "github repo graceful fallback");
		const ghIssues = (await (
			await fetch(`${baseUrl}/api/github/issues?path=${encodeURIComponent(vaultDir)}`)
		).json()) as { available: boolean; issues: unknown[] };
		assert(ghIssues.available === false && Array.isArray(ghIssues.issues), "github issues fallback");
		check("GET /api/github/repo + /api/github/issues graceful fallback");

		// 20. Projects CRUD + Archive + Workspace (README + linked posts + tasks)
		const fakeRepoDir = join(vaultDir, "fake-repo");
		mkdirSync(fakeRepoDir, { recursive: true });
		writeFileSync(join(fakeRepoDir, "README.md"), "# Custom Studio App\n\nLive README content.\n", "utf8");
		const createdProj = (await (
			await fetch(`${baseUrl}/api/projects`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					slug: "custom-app",
					title: "Custom Studio App",
					summary: "Non-git flexible project",
					repo_path: fakeRepoDir,
					pinned: true,
					tags: ["local", "studio"],
					links: [{ label: "Docs", url: "https://example.com/docs", kind: "docs" }],
				}),
			})
		).json()) as { slug: string; pinned: boolean; links: { label: string }[] };
		assert(createdProj.slug === "custom-app" && createdProj.pinned === true, "project POST create");
		const archivedProj = (await (
			await fetch(`${baseUrl}/api/projects/custom-app`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: "Custom Studio App", status: "archived" }),
			})
		).json()) as { status: string; links: { label: string }[] };
		assert(archivedProj.status === "archived" && archivedProj.links.length === 1, "project PUT archive preserves links");
		const ws = (await (await fetch(`${baseUrl}/api/projects/custom-app/workspace`)).json()) as {
			project: { slug: string };
			readme_markdown: string;
			posts: unknown[];
			tasks: unknown[];
		};
		assert(ws.project.slug === "custom-app" && ws.readme_markdown.includes("Live README content"), "project workspace README");
		check("POST/PUT /api/projects + GET /api/projects/:slug/workspace (README + links)");

		// 21. Tasks / Kanban CRUD (boards/tasks.md)
		const createdTask = (await (
			await fetch(`${baseUrl}/api/tasks`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title: "Ship Kanban board",
					project: "custom-app",
					status: "todo",
					priority: "high",
					tags: ["phase-8"],
				}),
			})
		).json()) as { id: string; status: string };
		assert(Boolean(createdTask.id) && createdTask.status === "todo", "task POST");
		const movedTask = (await (
			await fetch(`${baseUrl}/api/tasks/${createdTask.id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "in_progress" }),
			})
		).json()) as { status: string };
		assert(movedTask.status === "in_progress", "task PUT move status");
		const projTasks = (await (await fetch(`${baseUrl}/api/tasks?project=custom-app`)).json()) as {
			id: string;
		}[];
		assert(projTasks.some((t) => t.id === createdTask.id), "task GET project filter");
		const delTaskRes = await fetch(`${baseUrl}/api/tasks/${createdTask.id}`, { method: "DELETE" });
		assert(delTaskRes.status === 200, "task DELETE");
		check("GET/POST/PUT/DELETE /api/tasks (Kanban)");

		// 22. Plugin Lifecycle (POST/PATCH/DELETE) + Catalog
		const pluginsWithCatalog = (await (await fetch(`${baseUrl}/api/plugins`)).json()) as {
			catalog: { id: string; stage: string }[];
		};
		assert(pluginsWithCatalog.catalog.length >= 10, `catalog len ${pluginsWithCatalog.catalog.length}`);
		const newPlugin = (await (
			await fetch(`${baseUrl}/api/plugins`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ id: "my-custom-plug", name: "My Custom Plugin", kind: "hybrid" }),
			})
		).json()) as { id: string; enabled: boolean };
		assert(newPlugin.id === "my-custom-plug" && newPlugin.enabled === true, "plugin POST");
		const toggledPlugin = (await (
			await fetch(`${baseUrl}/api/plugins/my-custom-plug`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ enabled: false }),
			})
		).json()) as { enabled: boolean };
		assert(toggledPlugin.enabled === false, "plugin PATCH disable");
		const delPlugin = await fetch(`${baseUrl}/api/plugins/my-custom-plug`, { method: "DELETE" });
		assert(delPlugin.status === 200, "plugin DELETE");
		check(`POST/PATCH/DELETE /api/plugins + catalog (${pluginsWithCatalog.catalog.length} items)`);

		// 23. 3-Tier AI Router (Tier 1 instant 0-quota + SSE event: tool)
		const aiInstantRes = await fetch(`${baseUrl}/api/ai/prompt`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ prompt: "add task Instant router check @custom-app", tier: "auto" }),
		});
		assert(aiInstantRes.status === 200, `ai instant status ${aiInstantRes.status}`);
		const aiSseBody = await aiInstantRes.text();
		assert(aiSseBody.includes("event: tool") && aiSseBody.includes("task_manage"), "ai SSE tool event");
		assert(aiSseBody.includes("Instant router check"), "ai SSE chunk text");
		check("POST /api/ai/prompt Tier 1 instant router + SSE tool event");

		// 24. Structured JSONL Logger & Filtered /api/logs + DELETE /api/logs
		const badNotFound = await fetch(`${baseUrl}/api/projects/does-not-exist-xyz`);
		assert(badNotFound.status === 404, "trigger 404 log entry");
		const logsRes = (await (await fetch(`${baseUrl}/api/logs?level=error,warn`)).json()) as {
			entries: { level: string; source: string }[];
			warn_count: number;
		};
		assert(logsRes.entries.length >= 1 && logsRes.warn_count >= 1, "filtered logs captured warn/error");
		const logAllRes = (await (await fetch(`${baseUrl}/api/logs`)).json()) as {
			error_count: number;
		};
		const logErrRes = (await (await fetch(`${baseUrl}/api/logs?level=error`)).json()) as {
			error_count: number;
		};
		assert(logAllRes.error_count === logErrRes.error_count, "error_count matches across filters");
		const logInfoRes = (await (await fetch(`${baseUrl}/api/logs?level=info`)).json()) as {
			entries: Array<{ level: string; source: string }>;
		};
		assert(
			logInfoRes.entries.some((e) => e.level === "info" && e.source === "studio"),
			"studio save emits info log",
		);
		const clearedLogs = (await (await fetch(`${baseUrl}/api/logs`, { method: "DELETE" })).json()) as {
			ok: boolean;
		};
		assert(clearedLogs.ok === true, "clear logs");
		check("GET/DELETE /api/logs structured JSONL filtering + info logs + badge parity");

		// 25. GET/POST/DELETE /api/templates + POST /api/content/lint
		const templates = (await (await fetch(`${baseUrl}/api/templates`)).json()) as {
			slug: string;
		}[];
		assert(
			templates.length >= 7 && templates.some((t) => t.slug === "youtube"),
			`templates len ${templates.length}`,
		);
		const createdTpl = (await (
			await fetch(`${baseUrl}/api/templates`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					slug: "podcast-notes",
					name: "Podcast Show Notes",
					platform: "podcast",
					body: "## Episode Summary\n\n## Links",
				}),
			})
		).json()) as { slug: string; builtin: boolean };
		assert(createdTpl.slug === "podcast-notes" && !createdTpl.builtin, "template POST");
		const delTpl = await fetch(`${baseUrl}/api/templates/podcast-notes`, { method: "DELETE" });
		assert(delTpl.status === 200, "template DELETE");
		const lint = (await (
			await fetch(`${baseUrl}/api/content/lint`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title: "Test Draft",
					body: "Let us delve into this game-changer seamless tapestry of ideas.",
				}),
			})
		).json()) as { words: number; ai_cliches: string[]; warnings: string[] };
		assert(lint.words >= 10 && lint.ai_cliches.includes("delve") && lint.warnings.length >= 1, "prose lint");
		check("GET/POST/DELETE /api/templates + POST /api/content/lint");

		// 26. GET/POST/DELETE /api/snippets
		const createdSnip = (await (
			await fetch(`${baseUrl}/api/snippets`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title: "PR Review Playbook",
					kind: "prompt",
					tags: ["review"],
					body: "Review diff for edge cases and missing tests.",
				}),
			})
		).json()) as { slug: string; kind: string };
		assert(createdSnip.slug === "pr-review-playbook" && createdSnip.kind === "prompt", "snippet POST");
		const snips = (await (await fetch(`${baseUrl}/api/snippets`)).json()) as { slug: string }[];
		assert(snips.some((s) => s.slug === "pr-review-playbook"), "snippet GET");
		const delSnip = await fetch(`${baseUrl}/api/snippets/pr-review-playbook`, { method: "DELETE" });
		assert(delSnip.status === 200, "snippet DELETE");
		check("GET/POST/DELETE /api/snippets");

		// 27. GET /api/graph (backlinks & wikilinks)
		await fetch(`${baseUrl}/api/library/graph-link-note`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "Graph Link Note",
				body: "References [[taku]] and [[local-first-vault]].",
			}),
		});
		const graph = (await (await fetch(`${baseUrl}/api/graph`)).json()) as {
			nodes: { path: string }[];
			edges: { source: string; target: string }[];
			backlinks: Record<string, string[]>;
		};
		assert(graph.nodes.length >= 4 && graph.edges.length >= 2, `graph nodes=${graph.nodes.length} edges=${graph.edges.length}`);
		assert(
			(graph.backlinks["projects/taku.md"] ?? []).includes("library/graph-link-note.md"),
			"graph backlinks populated",
		);
		check(`GET /api/graph (${graph.nodes.length} nodes, ${graph.edges.length} edges)`);

		// 28. GET/POST/DELETE /api/rss + POST /api/library/clip validation
		const addedFeed = (await (
			await fetch(`${baseUrl}/api/rss`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ title: "Example Feed", url: "https://example.com/feed.xml" }),
			})
		).json()) as { id: string };
		assert(Boolean(addedFeed.id), "rss POST");
		const feeds = (await (await fetch(`${baseUrl}/api/rss`)).json()) as { id: string }[];
		assert(feeds.some((f) => f.id === addedFeed.id), "rss GET");
		const delFeed = await fetch(`${baseUrl}/api/rss/${addedFeed.id}`, { method: "DELETE" });
		assert(delFeed.status === 200, "rss DELETE");
		const badClip = await fetch(`${baseUrl}/api/library/clip`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ url: "file:///etc/passwd" }),
		});
		assert(badClip.status === 400, `clip invalid protocol status ${badClip.status}`);
		check("GET/POST/DELETE /api/rss + POST /api/library/clip validation");

		// 29. GET /api/projects/:slug/git-diff + GET /api/digest/weekly
		const diffRes = (await (
			await fetch(`${baseUrl}/api/projects/custom-app/git-diff`)
		).json()) as { available: boolean; commits: unknown[] };
		assert(diffRes.available === false && Array.isArray(diffRes.commits), "git-diff graceful non-git");
		const digest = (await (await fetch(`${baseUrl}/api/digest/weekly`)).json()) as {
			week_start: string;
			week_end: string;
			markdown: string;
		};
		assert(Boolean(digest.week_start) && digest.markdown.includes("Weekly Ship Digest"), "weekly digest");
		check("GET /api/projects/:slug/git-diff + GET /api/digest/weekly");

		// 30. POST /api/visual/render (tool=svg browser-first save) + POST /api/github/sync-board fallback
		const svgSave = (await (
			await fetch(`${baseUrl}/api/visual/render`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					tool: "svg",
					project: "custom-app",
					name: "social-card",
					source: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect width="100" height="50"/></svg>',
				}),
			})
		).json()) as { status: string; output_path: string };
		assert(svgSave.status === "rendered" && svgSave.output_path === "media/custom-app/social-card.svg", "visual svg save");
		const savedSvgFetch = await fetch(`${baseUrl}/api/media/file/custom-app/social-card.svg`);
		assert(savedSvgFetch.status === 200, "fetch saved svg asset");
		const syncRes = (await (
			await fetch(`${baseUrl}/api/github/sync-board`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ path: vaultDir }),
			})
		).json()) as { ok: boolean; synced: number };
		assert(syncRes.ok === false && syncRes.synced === 0, "github sync-board graceful fallback");
		check("POST /api/visual/render (svg) + POST /api/github/sync-board");

		// 31. PATCH /api/projects/:slug + POST /api/ai/generate-kit + GET /api/queue
		const patchedProj = (await (
			await fetch(`${baseUrl}/api/projects/custom-app`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ demo_url: "https://example.com/demo" }),
			})
		).json()) as { demo_url?: string; title: string };
		assert(patchedProj.demo_url === "https://example.com/demo" && patchedProj.title === "Custom Studio App", "project PATCH preserves title + demo_url");
		const kit = (await (
			await fetch(`${baseUrl}/api/ai/generate-kit`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					thought: "Shipped local queue and mood generator",
					project: "custom-app",
					mood: "ship-log",
					create_tasks: true,
				}),
			})
		).json()) as { title: string; created_tasks: unknown[] };
		assert(Boolean(kit.title) && kit.created_tasks.length >= 1, "generate-kit created tasks");
		const queue = (await (await fetch(`${baseUrl}/api/queue`)).json()) as {
			items: Array<{ id: string }>;
			active_count: number;
		};
		assert(queue.items.length >= 2 && queue.active_count === 0, `queue items=${queue.items.length}`);
		const cancelMissing = await fetch(`${baseUrl}/api/queue/nonexistent/cancel`, { method: "POST" });
		assert(cancelMissing.status === 404, `cancel missing status ${cancelMissing.status}`);
		const cancelRes = (await (
			await fetch(`${baseUrl}/api/queue/${encodeURIComponent(queue.items[0].id)}/cancel`, {
				method: "POST",
			})
		).json()) as { ok: boolean; item: { status: string } };
		assert(cancelRes.ok && cancelRes.item.status === "canceled", "cancel queue item");
		const clearQueueRes = (await (
			await fetch(`${baseUrl}/api/queue`, { method: "DELETE" })
		).json()) as { ok: boolean; cleared: number };
		assert(clearQueueRes.ok && clearQueueRes.cleared >= 1, "clear queue");
		const impRes = (await (
			await fetch(`${baseUrl}/api/projects/import-git`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ git_url: "https://github.com/example/imported-demo.git" }),
			})
		).json()) as { slug: string; repo_url: string };
		assert(impRes.slug === "imported-demo" && impRes.repo_url.includes("imported-demo"), "import git project");
		check(`PATCH /api/projects + import-git + POST /api/ai/generate-kit + GET/cancel/clear /api/queue (${queue.items.length} jobs)`);

		console.log(`HTTP E2E passed: ${passed}/31 checks`);
	} finally {
		try {
			server.kill("SIGTERM");
		} catch {}
		await Promise.race([server.exited, Bun.sleep(2000)]);
	}
}

async function runMcpSmoke(vaultDir: string) {
	const payload =
		[
			JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "initialize",
				params: {
					protocolVersion: "2025-11-25",
					capabilities: {},
					clientInfo: { name: "taku-e2e", version: "0.10.0-beta" },
				},
			}),
			JSON.stringify({
				jsonrpc: "2.0",
				method: "notifications/initialized",
			}),
			JSON.stringify({
				jsonrpc: "2.0",
				id: 2,
				method: "tools/list",
				params: {},
			}),
			JSON.stringify({
				jsonrpc: "2.0",
				id: 3,
				method: "prompts/list",
				params: {},
			}),
			JSON.stringify({
				jsonrpc: "2.0",
				id: 4,
				method: "tools/call",
				params: { name: "daily_brief", arguments: {} },
			}),
		].join("\n") + "\n";

	const proc = Bun.spawn(["bun", mcpEntry], {
		cwd: rootDir,
		env: {
			...process.env,
			TAKU_VAULT_PATH: vaultDir,
			TAKU_KIROKU_DB: join(vaultDir, "missing-kiroku.db"),
			TAKU_ENABLE_REMINDERS: "false",
		},
		stdin: new Blob([payload]),
		stdout: "pipe",
		stderr: "pipe",
	});

	const stdout = await new Response(proc.stdout).text();
	const exitCode = await proc.exited;
	assert(exitCode === 0, `mcp exit code ${exitCode}`);

	const lines = stdout
		.split("\n")
		.map((l) => l.trim())
		.filter((l) => l.startsWith("{"));
	assert(lines.length >= 4, `expected >= 4 JSON-RPC responses, got ${lines.length}`);

	const initResp = JSON.parse(lines[0]) as { id: number; result?: { serverInfo?: { name: string } } };
	assert(initResp.id === 1 && initResp.result?.serverInfo?.name === "taku", "mcp initialize response");

	const listResp = JSON.parse(lines[1]) as { id: number; result?: { tools?: { name: string }[] } };
	const tools = listResp.result?.tools ?? [];
	assert(listResp.id === 2 && tools.length === 28, `mcp tools/list expected 28 tools, got ${tools.length}`);

	const promptsResp = JSON.parse(lines[2]) as {
		id: number;
		result?: { prompts?: { name: string }[] };
	};
	const prompts = promptsResp.result?.prompts ?? [];
	assert(promptsResp.id === 3 && prompts.length >= 4, `mcp prompts/list expected >= 4, got ${prompts.length}`);

	const callResp = JSON.parse(lines[3]) as {
		id: number;
		result?: { content?: { text?: string }[] };
	};
	assert(callResp.id === 4 && (callResp.result?.content?.[0]?.text ?? "").includes("backlog"), "mcp daily_brief call");

	console.log(
		`  [ok] live stdio MCP initialize + tools/list (${tools.length} tools) + prompts/list (${prompts.length} playbooks) + daily_brief call`,
	);
}

const tempVault = mkdtempSync(join(tmpdir(), "taku-e2e-"));
try {
	console.log(`Running Taku v0.10.0-beta live E2E smoke on ${baseUrl} (vault: ${tempVault})`);
	await runHttpSmoke(tempVault);
	await runMcpSmoke(tempVault);

	// Unified taku CLI smoke against the same isolated sandbox vault
	const cliDoc = Bun.spawnSync(["bun", "scripts/taku-cli.ts", "doctor", "--json"], {
		env: { ...process.env, TAKU_VAULT_DIR: tempVault },
		stdout: "pipe",
		stderr: "pipe",
	});
	assert(cliDoc.exitCode === 0, `taku cli doctor exit ${cliDoc.exitCode}`);
	const cliDocJson = JSON.parse(new TextDecoder().decode(cliDoc.stdout)) as { ok: boolean };
	assert(cliDocJson.ok === true, "taku cli doctor ok");

	const cliAudit = Bun.spawnSync(["bun", "scripts/taku-cli.ts", "audit", "--json"], {
		env: { ...process.env, TAKU_VAULT_DIR: tempVault },
		stdout: "pipe",
		stderr: "pipe",
	});
	assert(cliAudit.exitCode === 0, `taku cli audit exit ${cliAudit.exitCode}`);
	const cliAuditJson = JSON.parse(new TextDecoder().decode(cliAudit.stdout)) as { ok: boolean };
	assert(cliAuditJson.ok === true, "taku cli audit ok");
	console.log("  [ok] live taku CLI smoke (doctor --json, audit --json)");

	console.log("ALL LIVE E2E CHECKS PASSED");
} finally {
	rmSync(tempVault, { recursive: true, force: true });
}
