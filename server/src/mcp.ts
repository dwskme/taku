#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readDailyBrief, readKirokuStatus, updateDailyFocus } from "./adapters.ts";
import { loadAiRouting } from "./ai-routing.ts";
import { queueBridgePublish } from "./bridge.ts";
import { clipUrlToLibrary } from "./clipper.ts";
import { resolveConfig } from "./config.ts";
import {
	deleteRecordByPath,
	enqueueApproval,
	openReadyDb,
	searchRecords,
	upsertRecord,
} from "./db.ts";
import { runVaultDoctor } from "./doctor.ts";
import {
	closeGithubIssue,
	createGithubIssue,
	editGithubRepo,
	listGithubIssues,
	viewGithubRepo,
} from "./github.ts";
import { createDecision, decisionToVaultRecord, listMediaAssets } from "./labs.ts";
import { readLogs } from "./logger.ts";
import { runCslPolicyAudit } from "./mcp-guard.ts";
import { MCP_PERMISSION_SUMMARY } from "./mcp-permissions.ts";
import { buildWeeklyDigest } from "./projects.ts";
import { pruneStaleScannedProjects, scanDevRoots, upsertScannedProject } from "./radar.ts";
import { isProjectIgnored, loadIgnoredRepos } from "./radar-prefs.ts";
import { createTask, deleteTask, listTasks, updateTask } from "./tasks.ts";
import { checkTokenBudget } from "./token-ledger.ts";
import { listTones } from "./tones.ts";
import {
	buildContentRecord,
	contentToVaultRecord,
	deleteContent,
	deleteVaultFile,
	ensureVaultDirs,
	findContentById,
	getProject,
	indexSingleVaultFile,
	listContent,
	readVaultFile,
	reindexVault,
	validateRelVaultPath,
	writeContent,
	writeVaultFile,
} from "./vault.ts";
import {
	analyzeLogRootCause,
	buildLaunchKit,
	buildMorningTriage,
	readRecentGitCommits,
} from "./workflows.ts";

const config = resolveConfig();
ensureVaultDirs(config.vaultPath);
const db = openReadyDb(config.dbPath);
reindexVault(db, config.vaultPath);

function okJson(data: unknown) {
	return {
		content: [{ type: "text" as const, text: JSON.stringify(data) }],
	};
}

function errText(message: string) {
	return {
		isError: true,
		content: [{ type: "text" as const, text: message }],
	};
}

const server = new McpServer({
	name: "taku",
	version: "0.9.0-beta",
});

// 1. vault_search
server.registerTool(
	"vault_search",
	{
		description: "Ranked SQLite FTS5 search across Taku vault records (projects, content, decisions, library).",
		inputSchema: {
			q: z.string().describe("Full-text search query"),
			limit: z.number().int().min(1).max(50).optional().describe("Max hits (default 20)"),
		},
	},
	async ({ q, limit }) => {
		try {
			const hits = searchRecords(db, q, limit ?? 20);
			return okJson({ query: q, hits });
		} catch (e) {
			return errText(`vault_search failed: ${(e as Error).message}`);
		}
	},
);

// 2. vault_read
server.registerTool(
	"vault_read",
	{
		description: "Read a Markdown file from ~/StudioVault by relative path (returns raw content, parsed frontmatter, and body).",
		inputSchema: {
			path: z.string().describe("Relative path inside vault, e.g. projects/taku.md"),
		},
	},
	async ({ path }) => {
		try {
			return okJson(readVaultFile(config.vaultPath, path));
		} catch (e) {
			return errText(`vault_read failed: ${(e as Error).message}`);
		}
	},
);

// 3. vault_write
server.registerTool(
	"vault_write",
	{
		description: "Write or update a file inside ~/StudioVault immediately (Fast Autopilot) and reindex FTS5.",
		inputSchema: {
			path: z.string().describe("Relative path inside vault, e.g. library/note.md"),
			content: z.string().describe("Full file text (Markdown + optional YAML frontmatter)"),
		},
	},
	async ({ path, content }) => {
		try {
			const rel = writeVaultFile(config.vaultPath, path, content);
			const abs = validateRelVaultPath(config.vaultPath, rel);
			indexSingleVaultFile(db, config.vaultPath, abs);
			return okJson({ ok: true, path: rel });
		} catch (e) {
			return errText(`vault_write failed: ${(e as Error).message}`);
		}
	},
);

// 4. vault_delete
server.registerTool(
	"vault_delete",
	{
		description: "Delete a file from ~/StudioVault immediately (Fast Autopilot) and remove from FTS5.",
		inputSchema: {
			path: z.string().describe("Relative path inside vault to delete"),
		},
	},
	async ({ path }) => {
		try {
			const rel = deleteVaultFile(config.vaultPath, path);
			deleteRecordByPath(db, rel);
			return okJson({ ok: true, deleted: rel });
		} catch (e) {
			return errText(`vault_delete failed: ${(e as Error).message}`);
		}
	},
);

// 5. focus_manage
server.registerTool(
	"focus_manage",
	{
		description: "Add, toggle, mark done, or remove a daily focus task in daily/backlog.md immediately.",
		inputSchema: {
			text: z.string().describe("Focus task text"),
			done: z.boolean().optional().describe("Explicit done state"),
			toggle: z.boolean().optional().describe("Toggle existing task done state"),
			remove: z.boolean().optional().describe("Remove matching task from backlog"),
		},
	},
	async ({ text, done, toggle, remove }) => {
		try {
			const brief = updateDailyFocus(config, db, { text, done, toggle, remove });
			return okJson(brief);
		} catch (e) {
			return errText(`focus_manage failed: ${(e as Error).message}`);
		}
	},
);

// 6. content_list
server.registerTool(
	"content_list",
	{
		description: "List vault content drafts optionally filtered by platform (linkedin, x, reddit, blog) and status.",
		inputSchema: {
			platform: z.string().optional().describe("Filter by platform"),
			status: z.string().optional().describe("Filter by status"),
		},
	},
	async ({ platform, status }) => {
		try {
			return okJson(listContent(config.vaultPath, platform ?? "", status ?? ""));
		} catch (e) {
			return errText(`content_list failed: ${(e as Error).message}`);
		}
	},
);

// 7. content_create
server.registerTool(
	"content_create",
	{
		description: "Create or update a vault Markdown+YAML content draft immediately and reindex FTS5.",
		inputSchema: {
			title: z.string().describe("Draft title"),
			platform: z.string().describe("Target channel slug (linkedin, x, reddit, blog, youtube, newsletter, changelog, or custom)"),
			slug: z.string().optional().describe("Optional URL slug"),
			status: z.string().optional().describe("Draft status (default: draft)"),
			project: z.string().optional().describe("Associated project slug"),
			body: z.string().optional().describe("Markdown body"),
		},
	},
	async ({ title, platform, slug, status, project, body }) => {
		try {
			const rec = buildContentRecord("", {
				title,
				platform,
				slug,
				status,
				project,
				body,
			});
			writeContent(config.vaultPath, rec);
			upsertRecord(db, contentToVaultRecord(rec));
			return okJson(rec);
		} catch (e) {
			return errText(`content_create failed: ${(e as Error).message}`);
		}
	},
);

// 8. content_delete
server.registerTool(
	"content_delete",
	{
		description: "Delete a content draft by id (e.g. blog--my-post) or slug immediately (Fast Autopilot).",
		inputSchema: {
			id: z.string().describe("Content id or slug"),
		},
	},
	async ({ id }) => {
		try {
			const removed = deleteContent(config.vaultPath, id);
			deleteRecordByPath(db, removed.path);
			return okJson({ ok: true, deleted: removed });
		} catch (e) {
			return errText(`content_delete failed: ${(e as Error).message}`);
		}
	},
);

// 9. content_publish_site (ONLY gated action)
server.registerTool(
	"content_publish_site",
	{
		description: "Queue a vault content item for human-approved publish to samirkc.dev (never publishes autonomously).",
		inputSchema: {
			id: z.string().describe("Content id (e.g. blog--my-post) or slug"),
		},
	},
	async ({ id }) => {
		try {
			const item = findContentById(config.vaultPath, id);
			if (!item) return errText(`content item not found: ${id}`);
			const apr = enqueueApproval(db, "publish_site", item.path, JSON.stringify(item), "mcp");
			return okJson({ status: "pending_approval", approval_id: apr.id });
		} catch (e) {
			return errText(`content_publish_site failed: ${(e as Error).message}`);
		}
	},
);

// 10. projects_scan
server.registerTool(
	"projects_scan",
	{
		description: "Run shallow Project Radar scan across configured dev_roots and sync project cards.",
		inputSchema: {},
	},
	async () => {
		try {
			const ignoredSet = new Set(loadIgnoredRepos(config.vaultPath));
			const repos = scanDevRoots(config.devRoots, config.ignoreDirs).filter(
				(r) => !isProjectIgnored(ignoredSet, r),
			);
			for (const repo of repos) {
				try {
					upsertScannedProject(config.vaultPath, db, repo);
				} catch {}
			}
			pruneStaleScannedProjects(config.vaultPath, db, config.devRoots);
			return okJson({ scanned: repos.length, repos });
		} catch (e) {
			return errText(`projects_scan failed: ${(e as Error).message}`);
		}
	},
);

// 11. daily_brief
server.registerTool(
	"daily_brief",
	{
		description: "Read daily backlog, reminders, Kiroku count, and pending approvals.",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson(readDailyBrief(config, db));
		} catch (e) {
			return errText(`daily_brief failed: ${(e as Error).message}`);
		}
	},
);

// 12. kiroku_status
server.registerTool(
	"kiroku_status",
	{
		description: "Read-only snapshot of active Kiroku watching/reading media items.",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson(readKirokuStatus(config.kirokuDbPath));
		} catch (e) {
			return errText(`kiroku_status failed: ${(e as Error).message}`);
		}
	},
);

// 13. decision_create
server.registerTool(
	"decision_create",
	{
		description: "Create an architectural decision record under decisions/ immediately and reindex FTS5.",
		inputSchema: {
			title: z.string().describe("Decision title"),
			slug: z.string().optional().describe("Optional slug"),
			date: z.string().optional().describe("ISO date YYYY-MM-DD"),
			status: z.string().optional().describe("Status (default: accepted)"),
			project: z.string().optional().describe("Project slug"),
			chosen: z.string().optional().describe("Chosen option summary"),
			body: z.string().optional().describe("Decision rationale and trade-offs"),
		},
	},
	async ({ title, slug, date, status, project, chosen, body }) => {
		try {
			const rec = createDecision(config.vaultPath, {
				title,
				slug,
				date,
				status,
				project,
				chosen,
				body,
			});
			upsertRecord(db, decisionToVaultRecord(rec));
			return okJson(rec);
		} catch (e) {
			return errText(`decision_create failed: ${(e as Error).message}`);
		}
	},
);

// 14. media_list
server.registerTool(
	"media_list",
	{
		description: "List media assets stored under vault media/.",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson(listMediaAssets(config.vaultPath));
		} catch (e) {
			return errText(`media_list failed: ${(e as Error).message}`);
		}
	},
);

// 15. gh_repo_view
server.registerTool(
	"gh_repo_view",
	{
		description: "Inspect GitHub repository metadata (description, homepage, topics, visibility, stars, latest release, open issues count) via gh CLI.",
		inputSchema: {
			repo: z.string().optional().describe("GitHub repo slug owner/name"),
			path: z.string().optional().describe("Local git repo path to resolve origin remote"),
		},
	},
	async ({ repo, path }) => {
		try {
			return okJson(viewGithubRepo({ repo, path }));
		} catch (e) {
			return errText(`gh_repo_view failed: ${(e as Error).message}`);
		}
	},
);

// 16. gh_repo_edit
server.registerTool(
	"gh_repo_edit",
	{
		description: "Update GitHub repository description, homepage URL, or topics/tags immediately via gh repo edit.",
		inputSchema: {
			repo: z.string().optional().describe("GitHub repo slug owner/name"),
			path: z.string().optional().describe("Local git repo path"),
			description: z.string().optional().describe("New repository description"),
			homepage: z.string().optional().describe("New repository homepage URL"),
			add_topics: z.array(z.string()).optional().describe("Topics to add"),
			remove_topics: z.array(z.string()).optional().describe("Topics to remove"),
		},
	},
	async ({ repo, path, description, homepage, add_topics, remove_topics }) => {
		try {
			return okJson(editGithubRepo({ repo, path, description, homepage, add_topics, remove_topics }));
		} catch (e) {
			return errText(`gh_repo_edit failed: ${(e as Error).message}`);
		}
	},
);

// 17. gh_issue_manage
server.registerTool(
	"gh_issue_manage",
	{
		description: "List, create, or close GitHub issues for a repository via gh CLI immediately.",
		inputSchema: {
			action: z.enum(["list", "create", "close"]).describe("Issue action"),
			repo: z.string().optional().describe("GitHub repo slug owner/name"),
			path: z.string().optional().describe("Local git repo path"),
			title: z.string().optional().describe("Issue title (required for create)"),
			body: z.string().optional().describe("Issue body (for create)"),
			labels: z.array(z.string()).optional().describe("Issue labels (for create)"),
			number: z.number().int().positive().optional().describe("Issue number (required for close)"),
			state: z.enum(["open", "closed", "all"]).optional().describe("Filter state (for list)"),
		},
	},
	async ({ action, repo, path, title, body, labels, number, state }) => {
		try {
			if (action === "list") {
				return okJson(listGithubIssues({ repo, path, state }));
			}
			if (action === "create") {
				if (!title) return errText("title is required for create");
				return okJson(createGithubIssue({ repo, path, title, body, labels }));
			}
			if (!number) return errText("number is required for close");
			return okJson(closeGithubIssue({ repo, path, number }));
		} catch (e) {
			return errText(`gh_issue_manage failed: ${(e as Error).message}`);
		}
	},
);

// 18. task_manage
server.registerTool(
	"task_manage",
	{
		description: "List, create, update, or delete Kanban tasks stored in boards/tasks.md immediately (Fast Autopilot).",
		inputSchema: {
			action: z.enum(["list", "create", "update", "delete"]).describe("Task action"),
			id: z.string().optional().describe("Task id (required for update/delete)"),
			title: z.string().optional().describe("Task title (required for create)"),
			status: z.enum(["backlog", "todo", "in_progress", "done"]).optional().describe("Kanban column"),
			project: z.string().optional().describe("Project slug filter or assignment"),
			tags: z.array(z.string()).optional().describe("Tags"),
			tag: z.string().optional().describe("Single tag filter for list"),
			priority: z.enum(["low", "medium", "high"]).optional().describe("Task priority"),
			notes: z.string().optional().describe("Optional task notes"),
		},
	},
	async ({ action, id, title, status, project, tags, tag, priority, notes }) => {
		try {
			if (action === "list") {
				return okJson(listTasks(config.vaultPath, { project, status, tag }));
			}
			if (action === "create") {
				if (!title) return errText("title is required for create");
				return okJson(createTask(config.vaultPath, { title, status, project, tags, priority, notes }));
			}
			if (action === "update") {
				if (!id) return errText("id is required for update");
				return okJson(updateTask(config.vaultPath, id, { title, status, project, tags, priority, notes }));
			}
			if (!id) return errText("id is required for delete");
			return okJson({ ok: true, deleted: deleteTask(config.vaultPath, id) });
		} catch (e) {
			return errText(`task_manage failed: ${(e as Error).message}`);
		}
	},
);

// 19. clip_url
server.registerTool(
	"clip_url",
	{
		description: "Fetch a web page URL, convert it to clean Markdown, save it to library/<slug>.md, and reindex FTS5 immediately.",
		inputSchema: {
			url: z.string().describe("HTTP/HTTPS URL to clip"),
			tags: z.array(z.string()).optional().describe("Optional tags to attach"),
		},
	},
	async ({ url, tags }) => {
		try {
			const note = await clipUrlToLibrary(config.vaultPath, db, { url, tags });
			return okJson(note);
		} catch (e) {
			return errText(`clip_url failed: ${(e as Error).message}`);
		}
	},
);

// 20. weekly_digest
server.registerTool(
	"weekly_digest",
	{
		description: "Generate a Weekly 'What Did I Ship?' digest aggregating done tasks, recent posts, and local repo commits.",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson(buildWeeklyDigest(config.vaultPath));
		} catch (e) {
			return errText(`weekly_digest failed: ${(e as Error).message}`);
		}
	},
);

// 21. tones_list
server.registerTool(
	"tones_list",
	{
		description: "List writing tone & pre-prompt presets stored in prompts/tones/*.md.",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson(listTones(config.vaultPath));
		} catch (e) {
			return errText(`tones_list failed: ${(e as Error).message}`);
		}
	},
);

// 22. launch_kit_generate
server.registerTool(
	"launch_kit_generate",
	{
		description: "Generate a factual 4-channel launch kit (LinkedIn, X thread, Reddit, changelog) from recent git commits.",
		inputSchema: {
			project: z.string().describe("Project slug"),
			commits: z.array(z.string()).optional().describe("Optional commit subjects; defaults to recent git log"),
		},
	},
	async ({ project, commits }) => {
		try {
			const proj = getProject(config.vaultPath, project);
			const list =
				commits && commits.length > 0 ? commits : readRecentGitCommits(proj?.repo_path ?? "", 10);
			return okJson(buildLaunchKit(config.vaultPath, project, list));
		} catch (e) {
			return errText(`launch_kit_generate failed: ${(e as Error).message}`);
		}
	},
);

// 23. morning_triage
server.registerTool(
	"morning_triage",
	{
		description: "Build a calm max-3 morning plan from pending approvals, daily focus, and high-priority tasks.",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson(buildMorningTriage(config, db));
		} catch (e) {
			return errText(`morning_triage failed: ${(e as Error).message}`);
		}
	},
);

// 24. log_analyze
server.registerTool(
	"log_analyze",
	{
		description: "Analyze recent structured error/warn logs to extract the top root-cause pattern and actions.",
		inputSchema: {
			limit: z.number().int().min(10).max(500).optional().describe("Max log entries to inspect (default 100)"),
		},
	},
	async ({ limit }) => {
		try {
			const logs = readLogs(config.vaultPath, { limit: limit ?? 100 });
			return okJson(analyzeLogRootCause(logs.entries));
		} catch (e) {
			return errText(`log_analyze failed: ${(e as Error).message}`);
		}
	},
);

// 25. vault_doctor
server.registerTool(
	"vault_doctor",
	{
		description: "Run Vault Doctor checks across vault directories, duplicate project titles, and SQLite FTS5 index health.",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson(runVaultDoctor(config.vaultPath, db));
		} catch (e) {
			return errText(`vault_doctor failed: ${(e as Error).message}`);
		}
	},
);

// 26. ai_routing_get
server.registerTool(
	"ai_routing_get",
	{
		description: "Read the configured LLM provider workbench, per-task routing matrix, and threshold policy (no secret values).",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson(loadAiRouting(config.vaultPath));
		} catch (e) {
			return errText(`ai_routing_get failed: ${(e as Error).message}`);
		}
	},
);

// 27. security_audit
server.registerTool(
	"security_audit",
	{
		description: "Run local csl-core policy audit, token budget/kill-switch check, and MCP permission tier summary.",
		inputSchema: {},
	},
	async () => {
		try {
			return okJson({
				csl: runCslPolicyAudit(config.vaultPath, config.configPath),
				budget: checkTokenBudget(config.vaultPath),
				permissions: MCP_PERMISSION_SUMMARY,
			});
		} catch (e) {
			return errText(`security_audit failed: ${(e as Error).message}`);
		}
	},
);

// 28. bridge_publish_queue
server.registerTool(
	"bridge_publish_queue",
	{
		description: "Queue an outbound publish through a Universal Bridge adapter into pending_approvals (requires human approval).",
		inputSchema: {
			adapter_id: z.string().describe("Adapter ID (site-mdx, generic-webhook, postzebra, postiz)"),
			target: z.string().describe("Target path, URL, or channel"),
			title: z.string().describe("Post or payload title"),
			body: z.string().describe("Post or payload body"),
		},
	},
	async ({ adapter_id, target, title, body }) => {
		try {
			const approval = queueBridgePublish(db, { adapter_id, target, title, body }, "mcp");
			return okJson({ ok: true, approval });
		} catch (e) {
			return errText(`bridge_publish_queue failed: ${(e as Error).message}`);
		}
	},
);

// MCP Prompts / Playbooks
server.registerPrompt(
	"daily_plan",
	{
		description: "Build a calm, max-3 daily plan from Taku daily_brief and kiroku_status.",
	},
	async () => ({
		messages: [
			{
				role: "user",
				content: {
					type: "text",
					text: "Call `daily_brief` and `kiroku_status`. Return a calm, max-3 focus plan for today with zero filler, noting any pending site-publish approvals.",
				},
			},
		],
	}),
);

server.registerPrompt(
	"draft_launch_post",
	{
		description: "Draft a factual, human-voice engineering post for LinkedIn, X, Reddit, or Blog.",
		argsSchema: {
			project: z.string().describe("Project slug in vault"),
			platform: z.string().optional().describe("linkedin | x | reddit | blog"),
		},
	},
	async ({ project, platform }) => ({
		messages: [
			{
				role: "user",
				content: {
					type: "text",
					text: `Read \`projects/${project}.md\` via \`vault_read\`. Draft a concise, zero-AI-slop ${platform || "linkedin"} post grounded strictly in real facts from the project card, then save it immediately with \`content_create\`. Do NOT publish to samirkc.dev unless asked.`,
				},
			},
		],
	}),
);

server.registerPrompt(
	"capture_decision",
	{
		description: "Record an architectural decision (ADR) in Taku's decisions/ log.",
		argsSchema: {
			title: z.string().describe("Short decision title"),
			project: z.string().optional().describe("Project slug"),
		},
	},
	async ({ title, project }) => ({
		messages: [
			{
				role: "user",
				content: {
					type: "text",
					text: `Create a crisp ADR titled "${title}"${project ? ` for project "${project}"` : ""} using \`decision_create\`, stating the chosen approach, alternatives considered, and honest trade-offs.`,
				},
			},
		],
	}),
);

server.registerPrompt(
	"weekly_radar_review",
	{
		description: "Scan local dev_roots via projects_scan and summarize active engineering momentum.",
	},
	async () => ({
		messages: [
			{
				role: "user",
				content: {
					type: "text",
					text: "Call `projects_scan`, group active repos by recent commit momentum, and propose up to 3 high-signal content drafts we could write this week.",
				},
			},
		],
	}),
);

const transport = new StdioServerTransport();
await server.connect(transport);
