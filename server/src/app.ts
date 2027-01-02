import { basename } from "node:path";
import type { Database } from "bun:sqlite";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { readDailyBrief, readKirokuStatus, updateDailyFocus } from "./adapters.ts";
import { handleAiPrompt } from "./ai.ts";
import { PUBLISHER_ADAPTERS, queueBridgePublish } from "./bridge.ts";
import {
	type AiRoutingPolicy,
	discoverProviderModels,
	loadAiRouting,
	probeAiProviders,
	saveAiRouting,
	testProviderCompletion,
} from "./ai-routing.ts";
import { buildMcp2CliCommands, runCslPolicyAudit } from "./mcp-guard.ts";
import {
	addRssFeed,
	clipUrlToLibrary,
	deleteRssFeed,
	fetchRssItems,
	listRssFeeds,
} from "./clipper.ts";
import {
	loadSettings,
	refreshRuntimeConfig,
	resolveEffectiveProfile,
	saveSettings,
} from "./config.ts";
import { exportPortableConfig, lintWithPack, PROSE_LINT_PACKS } from "./customization.ts";
import { runVaultDoctor } from "./doctor.ts";
import {
	approveItem,
	countPendingApprovals,
	deleteRecordByPath,
	enqueueApproval,
	listApprovals,
	listJobRuns,
	recordHookJob,
	rejectItem,
	searchRecords,
	upsertRecord,
} from "./db.ts";
import { emitEvent, subscribeEvents } from "./events.ts";
import {
	closeGithubIssue,
	createGithubIssue,
	draftReleaseNotes,
	editGithubRepo,
	listGithubIssues,
	listGithubPrs,
	listGithubRuns,
	listGitWorktrees,
	syncGithubIssuesToBoard,
	viewGithubRepo,
} from "./github.ts";
import { buildVaultGraph } from "./graph.ts";
import {
	createDecision,
	decisionToVaultRecord,
	deleteDecision,
	deleteMediaFile,
	generateStoryboard,
	listDecisions,
	listMediaAssets,
	probeToolsStatus,
	readMediaFile,
	renameMediaFile,
	renderMediaAsset,
	renderVisual,
	seedDemoWorkspace,
} from "./labs.ts";
import { clearLogs, logEvent, readLogs } from "./logger.ts";
import { MCP_PLAYBOOKS, MCP_TOOLS } from "./mcp-catalog.ts";
import { MCP_PERMISSION_SUMMARY } from "./mcp-permissions.ts";
import { loadTokenLedger, setTokenLimits } from "./token-ledger.ts";
import { evaluatePlaybookDecision, PLAYBOOK_CATALOG } from "./playbooks.ts";
import { buildVoiceoverScript, VIDEO_STYLE_PRESETS } from "./media-kit.ts";
import { listTomlPlugins, parsePluginToml } from "./plugin-sdk.ts";
import { checkFileConflict, findBacklinks } from "./obsidian.ts";
import { createVaultBackupSnapshot, getOnboardingStatus } from "./onboarding.ts";
import { type GenerateKitRequest, generateMoodKit } from "./kit.ts";
import {
	hybridSearchLibrary,
	ingestPlainTextToLibrary,
	summarizeGraphStats,
} from "./library-ops.ts";
import { createVaultPlugin, deleteVaultPlugin, listPlugins, togglePlugin } from "./plugins.ts";
import {
	buildWeeklyDigest,
	createOrUpdateProject,
	getProjectGitDiff,
	getProjectWorkspace,
} from "./projects.ts";
import { cancelQueueJob, clearQueue, finishQueueJob, listQueue, startQueueJob } from "./queue.ts";
import { pruneStaleScannedProjects, scanDevRoots, upsertScannedProject } from "./radar.ts";
import {
	addIgnoredRepos,
	annotateDiscoveredRepos,
	isProjectIgnored,
	loadIgnoredRepos,
	removeIgnoredRepo,
} from "./radar-prefs.ts";
import { createSnippet, deleteSnippet, listSnippets, type SnippetCreate } from "./snippets.ts";
import { createTask, deleteTask, listTasks, updateTask } from "./tasks.ts";
import { runTaskDecisionTree } from "./task-runner.ts";
import {
	type ContentTemplateInput,
	createTemplate,
	deleteTemplate,
	lintContentProse,
	listTemplates,
} from "./templates.ts";
import { deleteTone, listTones, saveTone, type TonePresetInput } from "./tones.ts";
import { handleToolInstall } from "./tools.ts";
import { renderVisualPreset, VISUAL_PRESETS } from "./visual-presets.ts";
import {
	analyzeLogRootCause,
	buildCampaignBundle,
	buildLaunchKit,
	buildMorningTriage,
	draftAutoAdr,
	readRecentGitCommits,
} from "./workflows.ts";
import type {
	ContentUpsert,
	DecisionCreate,
	FocusUpdateRequest,
	LibraryNote,
	LibraryNoteUpsert,
	MediaRenderRequest,
	ProjectUpsert,
	StoryboardRequest,
	TakuConfig,
	TakuTomlSettings,
	TaskCreate,
	TaskUpdate,
	VisualRenderRequest,
} from "./types.ts";
import {
	BadRequestError,
	buildContentRecord,
	contentToVaultRecord,
	deleteContent,
	deleteLibraryNote,
	deleteProject,
	findContentById,
	getLibraryNote,
	getProject,
	libraryNoteToVaultRecord,
	listContent,
	listLibraryNotes,
	listProjects,
	NotFoundError,
	reindexVault,
	validateSlug,
	writeContent,
	writeLibraryNote,
} from "./vault.ts";

export function createApp(config: TakuConfig, db: Database): Hono {
	const app = new Hono();

	const allowedOrigins = new Set([
		config.corsOrigin,
		"http://localhost:5173",
		"http://127.0.0.1:5173",
		"http://localhost:4173",
	]);

	app.use(
		"/api/*",
		cors({
			origin: (origin) => {
				if (!origin) return config.corsOrigin;
				return allowedOrigins.has(origin) ? origin : "";
			},
			allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
			allowHeaders: ["Content-Type", "Authorization"],
		}),
	);

	app.onError((err, c) => {
		const status =
			err instanceof BadRequestError
				? 400
				: err instanceof NotFoundError
					? 404
					: typeof (err as { status?: number }).status === "number"
						? ((err as { status?: number }).status as 400 | 404 | 500)
						: 500;
		logEvent(config.vaultPath, {
			level: status >= 500 ? "error" : "warn",
			source: "api",
			task: `${c.req.method} ${c.req.path}`,
			msg: err.message || "Internal server error",
			error: err.stack?.split("\n")[0] || err.message,
			meta: { status },
		});
		return c.json({ error: err.message || "Internal server error" }, status);
	});

	app.get("/api/health", (c) => {
		return c.json({
			ok: true,
			engine: "bun",
			vault_path: config.vaultPath,
			vault_name: basename(config.vaultPath),
			sandbox: Boolean(process.env.TAKU_VAULT_DIR),
			pending_approvals: countPendingApprovals(db),
		});
	});

	app.get("/api/profile", (c) => {
		const projectSlug = c.req.query("project") ?? "";
		const personaId = c.req.query("persona") ?? "";
		const { settings } = loadSettings(config.configPath);
		const repoPath = projectSlug
			? listProjects(config.vaultPath).find((p) => p.slug === projectSlug)?.repo_path
			: undefined;
		return c.json(resolveEffectiveProfile(settings, { personaId, repoPath }));
	});

	app.get("/api/projects", (c) => {
		const ignoredSet = new Set(loadIgnoredRepos(config.vaultPath));
		return c.json(listProjects(config.vaultPath).filter((p) => !isProjectIgnored(ignoredSet, p)));
	});

	app.post("/api/projects", async (c) => {
		const draft = (await c.req.json()) as ProjectUpsert;
		const record = createOrUpdateProject(config.vaultPath, db, "", draft);
		emitEvent("vault.changed", { event: "upsert", path: `projects/${record.slug}.md` });
		return c.json(record);
	});

	app.get("/api/projects/:slug/workspace", (c) => {
		const slug = c.req.param("slug");
		return c.json(getProjectWorkspace(config.vaultPath, slug));
	});

	app.get("/api/projects/:slug/git-diff", (c) => {
		const slug = c.req.param("slug");
		return c.json(getProjectGitDiff(config.vaultPath, slug));
	});

	app.get("/api/digest/weekly", (c) => {
		const days = c.req.query("days") ? Number(c.req.query("days")) : 7;
		const project = c.req.query("project") ?? undefined;
		const showAllParam = c.req.query("show_all") ?? "";
		const showAll = showAllParam === "1" || showAllParam === "true";
		return c.json(buildWeeklyDigest(config.vaultPath, { days, project, showAll }));
	});

	app.get("/api/projects/:slug", (c) => {
		const slug = c.req.param("slug");
		const project = getProject(config.vaultPath, slug);
		if (!project) throw new NotFoundError(`Project not found: ${slug}`);
		return c.json(project);
	});

	app.put("/api/projects/:slug", async (c) => {
		const slug = c.req.param("slug");
		validateSlug(slug);
		const draft = (await c.req.json()) as ProjectUpsert;
		const record = createOrUpdateProject(config.vaultPath, db, slug, draft);
		emitEvent("vault.changed", { event: "upsert", path: `projects/${record.slug}.md` });
		return c.json(record);
	});

	app.patch("/api/projects/:slug", async (c) => {
		const slug = c.req.param("slug");
		validateSlug(slug);
		const draft = (await c.req.json()) as ProjectUpsert;
		const record = createOrUpdateProject(config.vaultPath, db, slug, draft);
		emitEvent("vault.changed", { event: "upsert", path: `projects/${record.slug}.md` });
		return c.json(record);
	});

	app.delete("/api/projects/:slug", (c) => {
		const slug = c.req.param("slug");
		const relPath = deleteProject(config.vaultPath, slug);
		deleteRecordByPath(db, relPath);
		emitEvent("vault.changed", { event: "unlink", path: relPath });
		return c.json({ ok: true, deleted: slug, path: relPath });
	});

	app.get("/api/radar", (c) => {
		const ignoredSet = new Set(loadIgnoredRepos(config.vaultPath));
		return c.json(listProjects(config.vaultPath).filter((p) => !isProjectIgnored(ignoredSet, p)));
	});

	app.post("/api/projects/import-git", async (c) => {
		const body = (await c.req.json()) as {
			git_url?: string;
			title?: string;
			slug?: string;
			summary?: string;
		};
		const gitUrl = body?.git_url?.trim() ?? "";
		if (!gitUrl || !/^(https?:\/\/|git@|ssh:\/\/)/i.test(gitUrl)) {
			throw new BadRequestError("Valid git_url (https://, ssh://, or git@) is required");
		}
		const cleaned = gitUrl.replace(/\.git$/i, "").replace(/\/+$/, "");
		const lastSegment = cleaned.split(/[/:]/).filter(Boolean).pop() ?? "imported-repo";
		const slug = (body.slug?.trim() || lastSegment)
			.toLowerCase()
			.replace(/[^a-z0-9-_]+/g, "-")
			.replace(/^-+|-+$/g, "");
		if (!slug) throw new BadRequestError("Could not derive project slug from git_url");
		const record = createOrUpdateProject(config.vaultPath, db, slug, {
			slug,
			title: body.title?.trim() || lastSegment,
			summary: body.summary?.trim() || `Imported from ${gitUrl}`,
			repo_url: gitUrl,
			status: "active",
		});
		emitEvent("vault.changed", { event: "import_git", path: `projects/${record.slug}.md` });
		return c.json(record);
	});

	app.get("/api/radar/ignored", (c) => {
		return c.json({ ignored: loadIgnoredRepos(config.vaultPath) });
	});

	app.post("/api/radar/ignored", async (c) => {
		const body = (await c.req.json()) as { slugs?: string[] };
		const next = addIgnoredRepos(config.vaultPath, Array.isArray(body.slugs) ? body.slugs : []);
		return c.json({ ignored: next });
	});

	app.delete("/api/radar/ignored/:slug", (c) => {
		const slug = c.req.param("slug");
		return c.json({ ignored: removeIgnoredRepo(config.vaultPath, slug) });
	});

	app.post("/api/radar/discover", (c) => {
		refreshRuntimeConfig(config);
		const discovered = scanDevRoots(config.devRoots, config.ignoreDirs);
		const existing = listProjects(config.vaultPath);
		const ignored = loadIgnoredRepos(config.vaultPath);
		return c.json({
			candidates: annotateDiscoveredRepos(discovered, existing, ignored),
			ignored,
		});
	});

	app.post("/api/radar/import-selected", async (c) => {
		refreshRuntimeConfig(config);
		const body = (await c.req.json()) as { slugs?: string[]; ignore_slugs?: string[] };
		const selected = new Set((body.slugs ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean));
		const ignored =
			Array.isArray(body.ignore_slugs) && body.ignore_slugs.length > 0
				? addIgnoredRepos(config.vaultPath, body.ignore_slugs)
				: loadIgnoredRepos(config.vaultPath);
		const ignoredSet = new Set(ignored);
		const discovered = scanDevRoots(config.devRoots, config.ignoreDirs);
		let imported = 0;

		for (const repo of discovered) {
			if (!selected.has(repo.slug.toLowerCase())) continue;
			if (isProjectIgnored(ignoredSet, repo)) continue;
			try {
				upsertScannedProject(config.vaultPath, db, repo);
				imported += 1;
			} catch {
				// Skip invalid slugs.
			}
		}
		emitEvent("vault.changed", { event: "radar_import", imported });
		return c.json({ ok: true, imported, ignored });
	});

	app.post("/api/radar/scan", (c) => {
		refreshRuntimeConfig(config);
		const job = startQueueJob({ kind: "sync", title: "Project Radar scan" });
		const ignoredSet = new Set(loadIgnoredRepos(config.vaultPath));
		const repos = scanDevRoots(config.devRoots, config.ignoreDirs).filter(
			(r) => !isProjectIgnored(ignoredSet, r),
		);
		for (const repo of repos) {
			try {
				upsertScannedProject(config.vaultPath, db, repo);
			} catch {
				// Skip repos with invalid slugs.
			}
		}
		const pruned = pruneStaleScannedProjects(config.vaultPath, db, config.devRoots);
		finishQueueJob(job.id, `scanned ${repos.length} repos, pruned ${pruned.length}`);
		emitEvent("vault.changed", {
			event: "radar_scan",
			scanned: repos.length,
			pruned: pruned.length,
		});
		return c.json({ scanned: repos.length, pruned, repos });
	});

	app.get("/api/content", (c) => {
		const platform = c.req.query("platform") ?? "";
		const status = c.req.query("status") ?? "";
		return c.json(listContent(config.vaultPath, platform, status));
	});

	app.post("/api/content/lint", async (c) => {
		const body = (await c.req.json()) as { body?: string; title?: string; platform?: string };
		return c.json(lintContentProse(body?.body ?? "", body?.title ?? "", body?.platform ?? ""));
	});

	app.get("/api/templates", (c) => {
		return c.json(listTemplates(config.vaultPath));
	});

	app.post("/api/templates", async (c) => {
		const input = (await c.req.json()) as ContentTemplateInput;
		const created = createTemplate(config.vaultPath, input);
		emitEvent("vault.changed", { event: "template_created", slug: created.slug });
		return c.json(created);
	});

	app.delete("/api/templates/:slug", (c) => {
		const slug = c.req.param("slug");
		const removed = deleteTemplate(config.vaultPath, slug);
		emitEvent("vault.changed", { event: "template_deleted", slug });
		return c.json(removed);
	});

	app.post("/api/content", async (c) => {
		const draft = (await c.req.json()) as ContentUpsert;
		if (!draft?.title || !draft?.platform) {
			throw new BadRequestError("title and platform are required");
		}
		const rec = buildContentRecord("", draft);
		writeContent(config.vaultPath, rec);
		upsertRecord(db, contentToVaultRecord(rec));
		logEvent(config.vaultPath, {
			level: "info",
			source: "studio",
			task: "save",
			msg: `Saved content draft "${rec.title}" (${rec.platform})`,
		});
		emitEvent("vault.changed", { event: "upsert", path: rec.path });
		return c.json(rec);
	});

	app.put("/api/content/:id", async (c) => {
		const id = c.req.param("id");
		const draft = (await c.req.json()) as ContentUpsert;
		if (!draft?.title || !draft?.platform) {
			throw new BadRequestError("title and platform are required");
		}
		const rec = buildContentRecord(id, draft);
		writeContent(config.vaultPath, rec);
		upsertRecord(db, contentToVaultRecord(rec));
		logEvent(config.vaultPath, {
			level: "info",
			source: "studio",
			task: "save",
			msg: `Updated content draft "${rec.title}" (${rec.platform})`,
		});
		emitEvent("vault.changed", { event: "upsert", path: rec.path });
		return c.json(rec);
	});

	app.delete("/api/content/:id", (c) => {
		const id = c.req.param("id");
		const removed = deleteContent(config.vaultPath, id);
		deleteRecordByPath(db, removed.path);
		emitEvent("vault.changed", { event: "unlink", path: removed.path });
		return c.json({ ok: true, deleted: removed });
	});

	// ONLY gated action under Fast Autopilot: external site publishing.
	app.post("/api/content/:id/publish-site", (c) => {
		const id = c.req.param("id");
		const item = findContentById(config.vaultPath, id);
		if (!item) throw new NotFoundError(`Content not found: ${id}`);
		const apr = enqueueApproval(db, "publish_site", item.path, JSON.stringify(item), "ui");
		emitEvent("approval.created", { approval_id: apr.id, target_path: item.path });
		return c.json({ status: "pending_approval", approval_id: apr.id });
	});

	app.get("/api/approvals", (c) => {
		return c.json(listApprovals(db));
	});

	app.post("/api/approvals/:id/approve", (c) => {
		const id = c.req.param("id");
		const updated = approveItem(db, config.vaultPath, config.siteRoot, id);
		emitEvent("approval.resolved", { id: updated.id, status: updated.status });
		return c.json(updated);
	});

	app.post("/api/approvals/:id/reject", (c) => {
		const id = c.req.param("id");
		const updated = rejectItem(db, id);
		emitEvent("approval.resolved", { id: updated.id, status: updated.status });
		return c.json(updated);
	});

	app.get("/api/kiroku", (c) => {
		if (!config.kirokuEnabled) {
			return c.json({ available: false, items: [] });
		}
		return c.json(readKirokuStatus(config.kirokuDbPath));
	});

	app.get("/api/daily", (c) => {
		return c.json(readDailyBrief(config, db));
	});

	app.post("/api/daily/focus", async (c) => {
		const req = (await c.req.json()) as FocusUpdateRequest;
		const brief = updateDailyFocus(config, db, req);
		emitEvent("vault.changed", { event: "focus", path: "daily/backlog.md" });
		return c.json(brief);
	});

	app.put("/api/daily/focus", async (c) => {
		const req = (await c.req.json()) as FocusUpdateRequest;
		const brief = updateDailyFocus(config, db, req);
		emitEvent("vault.changed", { event: "focus", path: "daily/backlog.md" });
		return c.json(brief);
	});

	app.delete("/api/daily/focus", async (c) => {
		let text = c.req.query("text") ?? "";
		if (!text) {
			try {
				const body = (await c.req.json()) as { text?: string };
				text = body?.text ?? "";
			} catch {
				// No JSON body provided.
			}
		}
		const brief = updateDailyFocus(config, db, { text, remove: true });
		emitEvent("vault.changed", { event: "focus", path: "daily/backlog.md" });
		return c.json(brief);
	});

	app.post("/api/library/clip", async (c) => {
		const input = (await c.req.json()) as { url: string; tags?: string[] };
		const note = await clipUrlToLibrary(config.vaultPath, db, input);
		emitEvent("vault.changed", { event: "clipped", path: note.path });
		return c.json(note);
	});

	app.get("/api/rss", (c) => {
		return c.json(listRssFeeds(config.vaultPath));
	});

	app.post("/api/rss", async (c) => {
		const input = (await c.req.json()) as { url: string; title?: string };
		const created = addRssFeed(config.vaultPath, input);
		return c.json(created);
	});

	app.delete("/api/rss/:id", (c) => {
		const id = c.req.param("id");
		return c.json(deleteRssFeed(config.vaultPath, id));
	});

	app.get("/api/rss/items", async (c) => {
		const limit = c.req.query("limit") ? Number(c.req.query("limit")) : 30;
		return c.json(await fetchRssItems(config.vaultPath, limit));
	});

	app.get("/api/snippets", (c) => {
		return c.json(listSnippets(config.vaultPath));
	});

	app.post("/api/snippets", async (c) => {
		const input = (await c.req.json()) as SnippetCreate;
		const created = createSnippet(config.vaultPath, input);
		emitEvent("vault.changed", { event: "snippet_created", slug: created.slug });
		return c.json(created);
	});

	app.delete("/api/snippets/:slug", (c) => {
		const slug = c.req.param("slug");
		const removed = deleteSnippet(config.vaultPath, slug);
		emitEvent("vault.changed", { event: "snippet_deleted", slug });
		return c.json(removed);
	});

	app.get("/api/graph", (c) => {
		return c.json(buildVaultGraph(config.vaultPath));
	});

	app.get("/api/library", (c) => {
		return c.json(listLibraryNotes(config.vaultPath));
	});

	app.get("/api/library/:slug", (c) => {
		const slug = c.req.param("slug");
		const note = getLibraryNote(config.vaultPath, slug);
		if (!note) throw new NotFoundError(`Library note not found: ${slug}`);
		return c.json(note);
	});

	app.put("/api/library/:slug", async (c) => {
		const slug = c.req.param("slug");
		validateSlug(slug);
		const draft = (await c.req.json()) as LibraryNoteUpsert;
		if (!draft?.title?.trim()) throw new BadRequestError("Note title is required");
		const note: LibraryNote = {
			slug,
			title: draft.title.trim(),
			tags: Array.isArray(draft.tags) ? draft.tags.map((t) => String(t).trim()).filter(Boolean) : [],
			status: draft.status?.trim() || "active",
			updated: draft.updated?.trim() || new Date().toISOString().slice(0, 10),
			body: draft.body ?? "",
			path: `library/${slug}.md`,
		};
		const relPath = writeLibraryNote(config.vaultPath, note);
		upsertRecord(db, libraryNoteToVaultRecord(note));
		logEvent(config.vaultPath, {
			level: "info",
			source: "library",
			task: "save",
			msg: `Saved library note "${note.title}"`,
		});
		emitEvent("vault.changed", { event: "upsert", path: relPath });
		return c.json(note);
	});

	app.delete("/api/library/:slug", (c) => {
		const slug = c.req.param("slug");
		const relPath = deleteLibraryNote(config.vaultPath, slug);
		deleteRecordByPath(db, relPath);
		emitEvent("vault.changed", { event: "unlink", path: relPath });
		return c.json({ ok: true, deleted: slug, path: relPath });
	});

	app.get("/api/tools/status", (c) => {
		return c.json(probeToolsStatus());
	});

	app.post("/api/tools/:name/install", (c) => {
		return handleToolInstall(c, c.req.param("name"), config.vaultPath);
	});

	app.get("/api/plugins", (c) => {
		return c.json(listPlugins(config));
	});

	app.post("/api/plugins", async (c) => {
		const body = (await c.req.json()) as Parameters<typeof createVaultPlugin>[1];
		const created = createVaultPlugin(config, body);
		emitEvent("vault.changed", { event: "plugin_created", id: created.id });
		return c.json(created);
	});

	app.patch("/api/plugins/:id", async (c) => {
		const id = c.req.param("id");
		const body = (await c.req.json()) as { enabled: boolean };
		const updated = togglePlugin(config, id, body.enabled);
		emitEvent("vault.changed", { event: "plugin_toggled", id, enabled: updated.enabled });
		return c.json(updated);
	});

	app.delete("/api/plugins/:id", (c) => {
		const id = c.req.param("id");
		const removed = deleteVaultPlugin(config, id);
		emitEvent("vault.changed", { event: "plugin_deleted", id });
		return c.json(removed);
	});

	app.get("/api/tasks", (c) => {
		const project = c.req.query("project") ?? undefined;
		const status = c.req.query("status") ?? undefined;
		const tag = c.req.query("tag") ?? undefined;
		return c.json(listTasks(config.vaultPath, { project, status, tag }));
	});

	app.post("/api/tasks", async (c) => {
		const input = (await c.req.json()) as TaskCreate;
		const created = createTask(config.vaultPath, input);
		emitEvent("vault.changed", { event: "task_created", id: created.id });
		return c.json(created);
	});

	app.put("/api/tasks/:id", async (c) => {
		const id = c.req.param("id");
		const patch = (await c.req.json()) as TaskUpdate;
		const updated = updateTask(config.vaultPath, id, patch);
		emitEvent("vault.changed", { event: "task_updated", id: updated.id });
		return c.json(updated);
	});

	app.delete("/api/tasks/:id", (c) => {
		const id = c.req.param("id");
		const removed = deleteTask(config.vaultPath, id);
		emitEvent("vault.changed", { event: "task_deleted", id });
		return c.json({ ok: true, deleted: removed });
	});

	app.get("/api/logs", (c) => {
		const levelParam = c.req.query("level") ?? "";
		const levels = levelParam
			? levelParam
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean)
			: [];
		const source = c.req.query("source") ?? undefined;
		const q = c.req.query("q") ?? undefined;
		const limit = c.req.query("limit") ? Number(c.req.query("limit")) : 100;
		return c.json(readLogs(config.vaultPath, { levels, source, q, limit }));
	});

	app.delete("/api/logs", (c) => {
		return c.json(clearLogs(config.vaultPath));
	});

	app.get("/api/github/repo", (c) => {
		const repo = c.req.query("repo") ?? undefined;
		const path = c.req.query("path") ?? undefined;
		return c.json(viewGithubRepo({ repo, path }));
	});

	app.patch("/api/github/repo", async (c) => {
		const body = (await c.req.json()) as {
			repo?: string;
			path?: string;
			description?: string;
			homepage?: string;
			add_topics?: string[];
			remove_topics?: string[];
		};
		const result = editGithubRepo(body);
		if (result.ok) {
			emitEvent("github.updated", { repo: result.repo });
		} else {
			logEvent(config.vaultPath, {
				level: "error",
				source: "github",
				task: "repo_edit",
				msg: result.error || "gh repo edit failed",
				meta: { repo: result.repo },
			});
		}
		return c.json(result, result.ok ? 200 : 502);
	});

	app.get("/api/github/issues", (c) => {
		const repo = c.req.query("repo") ?? undefined;
		const path = c.req.query("path") ?? undefined;
		const state = c.req.query("state") ?? "open";
		const limit = c.req.query("limit") ? Number(c.req.query("limit")) : 20;
		return c.json(listGithubIssues({ repo, path, state, limit }));
	});

	app.post("/api/github/issues", async (c) => {
		const body = (await c.req.json()) as {
			repo?: string;
			path?: string;
			title: string;
			body?: string;
			labels?: string[];
		};
		const result = createGithubIssue(body);
		if (result.ok) {
			emitEvent("github.updated", { repo: result.repo, issue: result.number });
		} else {
			logEvent(config.vaultPath, {
				level: "error",
				source: "github",
				task: "issue_create",
				msg: result.error || "gh issue create failed",
				meta: { repo: result.repo },
			});
		}
		return c.json(result, result.ok ? 200 : 502);
	});

	app.post("/api/github/sync-board", async (c) => {
		const body = (await c.req.json().catch(() => ({}))) as {
			repo?: string;
			path?: string;
			project?: string;
		};
		const result = syncGithubIssuesToBoard(config.vaultPath, body);
		if (result.ok) {
			emitEvent("vault.changed", { event: "github_board_sync", synced: result.synced });
		}
		return c.json(result);
	});

	app.post("/api/github/issues/:number/close", async (c) => {
		const num = Number(c.req.param("number"));
		const body = (await c.req.json().catch(() => ({}))) as { repo?: string; path?: string };
		const result = closeGithubIssue({ repo: body.repo, path: body.path, number: num });
		if (result.ok) {
			emitEvent("github.updated", { repo: result.repo, issue: num, state: "closed" });
		} else {
			logEvent(config.vaultPath, {
				level: "error",
				source: "github",
				task: "issue_close",
				msg: result.error || "gh issue close failed",
				meta: { repo: result.repo, number: num },
			});
		}
		return c.json(result, result.ok ? 200 : 502);
	});

	app.get("/api/decisions", (c) => {
		return c.json(listDecisions(config.vaultPath));
	});

	app.post("/api/decisions", async (c) => {
		const input = (await c.req.json()) as DecisionCreate;
		if (!input?.title) throw new BadRequestError("Decision title is required");
		const rec = createDecision(config.vaultPath, input);
		upsertRecord(db, decisionToVaultRecord(rec));
		emitEvent("vault.changed", { event: "upsert", path: rec.path });
		return c.json(rec);
	});

	app.delete("/api/decisions/:slug", (c) => {
		const slug = c.req.param("slug");
		const res = deleteDecision(config.vaultPath, slug);
		deleteRecordByPath(db, res.path);
		emitEvent("vault.changed", { event: "delete", path: res.path });
		return c.json(res);
	});

	app.get("/api/media", (c) => {
		return c.json(listMediaAssets(config.vaultPath));
	});

	app.get("/api/media/file/:project/:filename", (c) => {
		const project = c.req.param("project");
		const filename = c.req.param("filename");
		const { bytes, contentType } = readMediaFile(config.vaultPath, project, filename);
		return new Response(new Uint8Array(bytes), {
			status: 200,
			headers: { "Content-Type": contentType },
		});
	});

	app.delete("/api/media/file/:project/:filename", (c) => {
		const project = c.req.param("project");
		const filename = c.req.param("filename");
		const res = deleteMediaFile(config.vaultPath, project, filename);
		emitEvent("vault.changed", { event: "delete", path: res.path });
		return c.json(res);
	});

	app.patch("/api/media/file/:project/:filename", async (c) => {
		const project = c.req.param("project");
		const filename = c.req.param("filename");
		const body = (await c.req.json()) as { new_filename?: string };
		const res = renameMediaFile(config.vaultPath, project, filename, body.new_filename ?? "");
		emitEvent("vault.changed", { event: "rename", path: res.path });
		return c.json(res);
	});

	app.post("/api/visual/render", async (c) => {
		const req = (await c.req.json()) as VisualRenderRequest;
		const res = renderVisual(config.vaultPath, req);
		emitEvent("vault.changed", { event: "visual", path: res.output_path || res.source_path });
		return c.json(res);
	});

	app.post("/api/media/storyboard", async (c) => {
		const req = (await c.req.json()) as StoryboardRequest;
		const res = generateStoryboard(config.vaultPath, req);
		emitEvent("vault.changed", { event: "storyboard", path: res.storyboard_path });
		return c.json(res);
	});

	app.post("/api/media/render", async (c) => {
		const body = (await c.req.json()) as MediaRenderRequest;
		const res = renderMediaAsset(config.vaultPath, db, body);
		emitEvent("job.status", {
			id: res.job.id,
			job_name: res.job.job_name,
			status: res.job.status,
		});
		emitEvent("vault.changed", {
			event: "media_render",
			path: res.output_path || `media/${body.project}`,
		});
		return c.json(res);
	});

	app.post("/api/hooks/:name", (c) => {
		const name = c.req.param("name");
		const job = recordHookJob(db, name);
		emitEvent("job.status", { id: job.id, job_name: job.job_name, status: job.status });
		return c.json(job);
	});

	app.get("/api/jobs", (c) => {
		return c.json(listJobRuns(db));
	});

	app.post("/api/demo/seed", (c) => {
		const res = seedDemoWorkspace(config.vaultPath, db);
		emitEvent("vault.changed", { event: "seed", seeded: res.seeded });
		return c.json(res);
	});

	app.get("/api/mcp/catalog", (c) => {
		return c.json({
			tools: MCP_TOOLS,
			playbooks: MCP_PLAYBOOKS,
			counts: {
				tools: MCP_TOOLS.length,
				playbooks: MCP_PLAYBOOKS.length,
			},
		});
	});

	app.post("/api/reindex", (c) => {
		const indexed = reindexVault(db, config.vaultPath);
		const ts = new Date().toISOString();
		emitEvent("vault.changed", { event: "reindex", indexed, ts });
		return c.json({ ok: true, indexed, ts });
	});

	app.get("/api/search", (c) => {
		const query = c.req.query("q") ?? "";
		const hits = searchRecords(db, query, 20);
		return c.json({ query, hits });
	});

	app.get("/api/settings", (c) => {
		const loaded = loadSettings(config.configPath);
		return c.json(loaded);
	});

	app.put("/api/settings", async (c) => {
		const incoming = (await c.req.json()) as Partial<TakuTomlSettings>;
		const saved = saveSettings(incoming, config.configPath);
		refreshRuntimeConfig(config);
		emitEvent("settings.updated", { path: saved.path });
		return c.json({ ok: true, ...saved });
	});

	app.get("/api/events", (c) => {
		return streamSSE(c, async (stream) => {
			await stream.writeSSE({
				event: "connected",
				data: JSON.stringify({ ok: true, engine: "bun", vault_path: config.vaultPath }),
			});

			let closed = false;
			const unsubscribe = subscribeEvents((ev) => {
				if (closed) return;
				void stream.writeSSE({
					event: ev.type,
					data: JSON.stringify(ev),
				});
			});

			const heartbeat = setInterval(() => {
				if (closed) return;
				void stream.writeSSE({
					event: "ping",
					data: JSON.stringify({ ts: Date.now() }),
				});
			}, 15_000);

			await new Promise<void>((resolve) => {
				stream.onAbort(() => {
					closed = true;
					clearInterval(heartbeat);
					unsubscribe();
					resolve();
				});
			});
		});
	});

	app.get("/api/queue", (c) => {
		return c.json(listQueue());
	});

	app.delete("/api/queue", (c) => {
		return c.json(clearQueue());
	});

	app.post("/api/queue/:id/cancel", (c) => {
		const id = c.req.param("id");
		const item = cancelQueueJob(id, "Canceled by user");
		if (!item) return c.json({ error: "Queue job not found" }, 404);
		return c.json({ ok: true, item });
	});

	app.post("/api/ai/generate-kit", async (c) => {
		const body = (await c.req.json()) as GenerateKitRequest;
		return c.json(await generateMoodKit(config, db, body));
	});

	app.get("/api/tones", (c) => {
		return c.json(listTones(config.vaultPath));
	});

	app.put("/api/tones/:slug", async (c) => {
		const slug = c.req.param("slug");
		const body = (await c.req.json()) as TonePresetInput;
		const tone = saveTone(config.vaultPath, slug, body);
		emitEvent("vault.changed", { event: "tone_saved", slug: tone.slug });
		return c.json(tone);
	});

	app.delete("/api/tones/:slug", (c) => {
		const slug = c.req.param("slug");
		const result = deleteTone(config.vaultPath, slug);
		emitEvent("vault.changed", { event: "tone_deleted", slug: result.deleted });
		return c.json(result);
	});

	app.get("/api/ai/routing", (c) => {
		return c.json(loadAiRouting(config.vaultPath));
	});

	app.put("/api/ai/routing", async (c) => {
		const body = (await c.req.json()) as Partial<AiRoutingPolicy>;
		const policy = saveAiRouting(config.vaultPath, body);
		emitEvent("settings.updated", { scope: "ai_routing" });
		return c.json(policy);
	});

	app.post("/api/ai/probe", async (c) => {
		const policy = loadAiRouting(config.vaultPath);
		const results = await probeAiProviders(policy);
		return c.json({ ok: true, results });
	});

	app.post("/api/ai/providers/:id/models", async (c) => {
		const id = c.req.param("id");
		const policy = loadAiRouting(config.vaultPath);
		const profile = policy.providers.find((p) => p.id === id);
		if (!profile) return c.json({ error: `Provider '${id}' not found` }, 404);
		return c.json(await discoverProviderModels(profile));
	});

	app.post("/api/ai/providers/:id/test", async (c) => {
		const id = c.req.param("id");
		const policy = loadAiRouting(config.vaultPath);
		const profile = policy.providers.find((p) => p.id === id);
		if (!profile) return c.json({ error: `Provider '${id}' not found` }, 404);
		const rawBody = await c.req.json().catch(() => ({}));
		const body =
			rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
				? (rawBody as { model?: unknown; base_url?: unknown })
				: {};
		return c.json(
			await testProviderCompletion(profile, "Reply with OK", {
				model: typeof body.model === "string" ? body.model : undefined,
				base_url: typeof body.base_url === "string" ? body.base_url : undefined,
			}),
		);
	});

	app.post("/api/tasks/:id/run-tree", async (c) => {
		const id = c.req.param("id");
		const body = (await c.req.json().catch(() => ({}))) as {
			decision?: "approve" | "mark_done" | "skip";
			note?: string;
		};
		const result = runTaskDecisionTree(config.vaultPath, db, id, body);
		emitEvent("vault.changed", { event: "task_tree", id, status: result.status });
		if (result.status === "completed" && body.decision === "approve") {
			emitEvent("approval.created", { action: "task_tree", target: id });
		}
		return c.json(result);
	});

	app.get("/api/security/mcp2cli", (c) => {
		return c.json(buildMcp2CliCommands(config.vaultPath));
	});

	app.get("/api/security/csl-audit", (c) => {
		return c.json(runCslPolicyAudit(config.vaultPath, config.configPath));
	});

	app.post("/api/ai/prompt", (c) => handleAiPrompt(c, config, db));

	app.post("/api/workflows/launch-kit", async (c) => {
		const body = (await c.req.json()) as { project: string; commits?: string[] };
		const project = getProject(config.vaultPath, body.project);
		const commits =
			Array.isArray(body.commits) && body.commits.length > 0
				? body.commits
				: readRecentGitCommits(project?.repo_path ?? "", 10);
		return c.json(buildLaunchKit(config.vaultPath, body.project, commits));
	});

	app.post("/api/workflows/auto-adr", async (c) => {
		const body = (await c.req.json()) as {
			project: string;
			title?: string;
			context?: string;
			save?: boolean;
		};
		const result = draftAutoAdr(
			config.vaultPath,
			body.project,
			body.title ?? "",
			body.context ?? "",
			Boolean(body.save),
		);
		if (result.saved) {
			upsertRecord(db, decisionToVaultRecord(result.saved));
			emitEvent("vault.changed", { event: "decision_created", slug: result.saved.slug });
		}
		return c.json(result);
	});

	app.get("/api/workflows/log-analysis", (c) => {
		const logs = readLogs(config.vaultPath, { limit: 100 });
		return c.json(analyzeLogRootCause(logs.entries));
	});

	app.get("/api/workflows/morning-triage", (c) => {
		return c.json(buildMorningTriage(config, db));
	});

	app.get("/api/github/prs", (c) => {
		return c.json(listGithubPrs({ repo: c.req.query("repo"), path: c.req.query("path") }));
	});

	app.get("/api/github/runs", (c) => {
		return c.json(listGithubRuns({ repo: c.req.query("repo"), path: c.req.query("path") }));
	});

	app.get("/api/projects/:slug/worktrees", (c) => {
		const slug = c.req.param("slug");
		const project = getProject(config.vaultPath, slug);
		return c.json({ project: slug, worktrees: listGitWorktrees(project?.repo_path ?? "") });
	});

	app.post("/api/github/release/queue", async (c) => {
		const body = (await c.req.json()) as {
			project: string;
			tag: string;
			commits?: string[];
			notes?: string;
		};
		const project = getProject(config.vaultPath, body.project);
		const tag = (body.tag ?? "").trim();
		if (!tag) return c.json({ error: "Release tag is required" }, 400);
		const commits =
			Array.isArray(body.commits) && body.commits.length > 0
				? body.commits
				: readRecentGitCommits(project?.repo_path ?? "", 15);
		const notes = body.notes?.trim() || draftReleaseNotes(tag, commits);
		const item = enqueueApproval(
			db,
			"github.release",
			body.project,
			JSON.stringify({
				project: body.project,
				tag,
				notes,
				repo_url: project?.repo_url ?? "",
			}),
			"ui",
		);
		emitEvent("approval.created", { id: item.id, action: "github.release", target: body.project });
		return c.json({ ok: true, approval: item, notes });
	});

	app.get("/api/security/tokens", (c) => {
		return c.json(loadTokenLedger(config.vaultPath));
	});

	app.put("/api/security/tokens/limits", async (c) => {
		const body = (await c.req.json()) as { daily_token_cap?: number; kill_switch?: boolean };
		return c.json(setTokenLimits(config.vaultPath, body));
	});

	app.get("/api/security/mcp-permissions", (c) => {
		return c.json(MCP_PERMISSION_SUMMARY);
	});

	app.get("/api/onboarding/status", (c) => {
		return c.json(getOnboardingStatus(config.vaultPath, config.configPath));
	});

	app.post("/api/backup/snapshot", (c) => {
		return c.json(createVaultBackupSnapshot(config.vaultPath));
	});

	app.get("/api/playbooks", (c) => {
		return c.json(PLAYBOOK_CATALOG);
	});

	app.post("/api/playbooks/:id/route", async (c) => {
		const id = c.req.param("id");
		const body = (await c.req.json()) as { answers?: Record<string, boolean> };
		return c.json(evaluatePlaybookDecision(id, body.answers ?? {}));
	});

	app.get("/api/doctor", (c) => {
		return c.json(runVaultDoctor(config.vaultPath, db));
	});

	app.get("/api/customization/lint-packs", (c) => {
		return c.json(PROSE_LINT_PACKS);
	});

	app.post("/api/customization/lint", async (c) => {
		const body = (await c.req.json()) as { text?: string; pack?: string };
		return c.json(lintWithPack(body.text ?? "", body.pack ?? "strict-devlog"));
	});

	app.get("/api/customization/export", (c) => {
		return c.json(exportPortableConfig(config.configPath, config.vaultPath));
	});

	app.get("/api/library/hybrid-search", (c) => {
		const query = c.req.query("q") ?? "";
		return c.json(hybridSearchLibrary(db, query, 20));
	});

	app.get("/api/graph/stats", (c) => {
		return c.json(summarizeGraphStats(config.vaultPath));
	});

	app.post("/api/library/ingest", async (c) => {
		const body = (await c.req.json()) as {
			title: string;
			source_url?: string;
			text: string;
			tags?: string[];
		};
		const note = ingestPlainTextToLibrary(config.vaultPath, db, body);
		emitEvent("vault.changed", { event: "library_ingested", slug: note.slug });
		return c.json({ ok: true, note });
	});

	app.get("/api/media/styles", (c) => {
		return c.json(VIDEO_STYLE_PRESETS);
	});

	app.post("/api/media/voiceover-script", async (c) => {
		const body = (await c.req.json()) as {
			title?: string;
			beats?: Array<{ time: string; label: string; copy: string }>;
		};
		return c.json(buildVoiceoverScript(body.title ?? "Product Demo", body.beats ?? []));
	});

	app.get("/api/visual/presets", (c) => {
		return c.json(VISUAL_PRESETS);
	});

	app.post("/api/visual/presets/render", async (c) => {
		const body = (await c.req.json()) as {
			preset_id: string;
			title: string;
			subtitle?: string;
			theme?: "ink" | "paper";
		};
		return c.json(
			renderVisualPreset(
				body.preset_id ?? "",
				body.title ?? "",
				body.subtitle ?? "",
				body.theme === "paper" ? "paper" : "ink",
			),
		);
	});

	app.get("/api/plugins/manifests", (c) => {
		return c.json(listTomlPlugins(config.vaultPath));
	});

	app.post("/api/plugins/manifests/validate", async (c) => {
		const body = (await c.req.json()) as { toml?: string };
		const manifest = parsePluginToml(body.toml ?? "");
		return c.json({ ok: true, manifest });
	});

	app.get("/api/bridge/adapters", (c) => {
		return c.json(PUBLISHER_ADAPTERS);
	});

	app.post("/api/bridge/publish", async (c) => {
		const body = (await c.req.json()) as {
			adapter_id: string;
			target: string;
			title: string;
			body: string;
		};
		const item = queueBridgePublish(db, body, "ui");
		emitEvent("approval.created", { id: item.id, action: item.action, target: item.target_path });
		return c.json({ ok: true, approval: item });
	});

	app.get("/api/obsidian/backlinks/:slug", (c) => {
		const slug = c.req.param("slug");
		return c.json(findBacklinks(config.vaultPath, slug));
	});

	app.post("/api/obsidian/check-conflict", async (c) => {
		const body = (await c.req.json()) as { path: string; client_mtime_ms: number };
		return c.json(
			checkFileConflict(config.vaultPath, body.path ?? "", Number(body.client_mtime_ms ?? 0)),
		);
	});

	app.get("/api/workflows/campaign-bundle/:slug", (c) => {
		const slug = c.req.param("slug");
		return c.json(buildCampaignBundle(config.vaultPath, slug));
	});

	return app;
}
