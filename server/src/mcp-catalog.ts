export interface McpToolDescriptor {
	name: string;
	category: string;
	description: string;
	example_args: Record<string, unknown>;
}

export interface McpPlaybookDescriptor {
	name: string;
	description: string;
	args: string[];
}

export const MCP_TOOLS: McpToolDescriptor[] = [
	{
		name: "vault_search",
		category: "vault",
		description: "Ranked SQLite FTS5 search across Taku vault records (projects, content, decisions, library).",
		example_args: { query: "local-first", limit: 10 },
	},
	{
		name: "vault_read",
		category: "vault",
		description: "Read a Markdown file from the vault by relative path (raw content, frontmatter, and body).",
		example_args: { path: "daily/backlog.md" },
	},
	{
		name: "vault_write",
		category: "vault",
		description: "Write or update a file inside the vault immediately (Fast Autopilot) and reindex FTS5.",
		example_args: { path: "library/note.md", content: "---\ntitle: Note\n---\n\nHello vault." },
	},
	{
		name: "vault_delete",
		category: "vault",
		description: "Delete a file from the vault immediately (Fast Autopilot) and remove from FTS5.",
		example_args: { path: "library/old-note.md" },
	},
	{
		name: "focus_manage",
		category: "desk",
		description: "Add, toggle, mark done, or remove a daily focus task in daily/backlog.md immediately.",
		example_args: { action: "add", text: "Ship release notes" },
	},
	{
		name: "content_list",
		category: "content",
		description: "List vault content drafts optionally filtered by platform (linkedin, x, reddit, blog) and status.",
		example_args: { platform: "linkedin", status: "draft" },
	},
	{
		name: "content_create",
		category: "content",
		description: "Create or update a vault Markdown+YAML content draft immediately and reindex FTS5.",
		example_args: {
			title: "Release notes draft",
			platform: "blog",
			status: "draft",
			body: "Short release summary.",
		},
	},
	{
		name: "content_delete",
		category: "content",
		description: "Delete a content draft by id (e.g. blog--my-post) or slug immediately.",
		example_args: { id: "blog--my-post" },
	},
	{
		name: "content_publish_site",
		category: "content",
		description: "Queue a vault content item for human-approved publish (never publishes autonomously).",
		example_args: { id: "blog--my-post" },
	},
	{
		name: "projects_scan",
		category: "radar",
		description: "Run shallow Project Radar scan across configured dev_roots and sync project cards.",
		example_args: {},
	},
	{
		name: "daily_brief",
		category: "desk",
		description: "Read daily backlog, reminders, Kiroku count, and pending approvals.",
		example_args: {},
	},
	{
		name: "kiroku_status",
		category: "adapters",
		description: "Read-only snapshot of active Kiroku watching/reading media items.",
		example_args: {},
	},
	{
		name: "decision_create",
		category: "visual",
		description: "Create an architectural decision record under decisions/ immediately and reindex FTS5.",
		example_args: {
			title: "Use SQLite FTS5 for local search",
			project: "taku",
			chosen: "bun:sqlite FTS5",
			body: "## Context\nFast local search with zero services.",
		},
	},
	{
		name: "media_list",
		category: "media",
		description: "List media assets stored under vault media/.",
		example_args: {},
	},
	{
		name: "gh_repo_view",
		category: "github",
		description: "Inspect GitHub repository metadata via gh CLI.",
		example_args: { repo: "owner/repo" },
	},
	{
		name: "gh_repo_edit",
		category: "github",
		description: "Update GitHub repository description, homepage URL, or topics via gh CLI.",
		example_args: { repo: "owner/repo", description: "Updated summary" },
	},
	{
		name: "gh_issue_manage",
		category: "github",
		description: "List, create, or close GitHub issues for a repository via gh CLI.",
		example_args: { action: "list", repo: "owner/repo" },
	},
	{
		name: "task_manage",
		category: "board",
		description: "List, create, update, or delete Kanban tasks stored in boards/tasks.md.",
		example_args: { action: "list" },
	},
	{
		name: "clip_url",
		category: "library",
		description: "Fetch a web page URL, convert it to clean Markdown, save to library/, and reindex FTS5.",
		example_args: { url: "https://example.com/article" },
	},
	{
		name: "weekly_digest",
		category: "radar",
		description: "Generate a Weekly 'What Did I Ship?' digest aggregating done tasks, posts, and commits.",
		example_args: {},
	},
	{
		name: "tones_list",
		category: "studio",
		description: "List writing tone & pre-prompt presets stored in prompts/tones/*.md.",
		example_args: {},
	},
	{
		name: "launch_kit_generate",
		category: "workflows",
		description: "Generate a factual 4-channel launch kit from recent git commits.",
		example_args: { project: "taku" },
	},
	{
		name: "morning_triage",
		category: "daily",
		description: "Build a calm max-3 morning plan from approvals, focus, and high-priority tasks.",
		example_args: {},
	},
	{
		name: "log_analyze",
		category: "diagnostics",
		description: "Analyze recent structured error/warn logs to find the top root-cause pattern.",
		example_args: { limit: 100 },
	},
	{
		name: "vault_doctor",
		category: "diagnostics",
		description: "Check vault directories, duplicate project titles, and SQLite FTS5 index health.",
		example_args: {},
	},
	{
		name: "ai_routing_get",
		category: "ai",
		description: "Read the LLM provider workbench, routing matrix, and threshold policy.",
		example_args: {},
	},
	{
		name: "security_audit",
		category: "security",
		description: "Run csl-core policy audit, token budget check, and MCP permission tier summary.",
		example_args: {},
	},
	{
		name: "bridge_publish_queue",
		category: "approvals",
		description: "Queue an outbound publish via a Universal Bridge adapter into pending_approvals.",
		example_args: {
			adapter_id: "generic-webhook",
			target: "https://example.com/hook",
			title: "Ship note",
			body: "Draft summary",
		},
	},
];

export const MCP_PLAYBOOKS: McpPlaybookDescriptor[] = [
	{
		name: "daily_plan",
		description: "Build a calm, max-3 daily plan from Taku daily_brief and kiroku_status.",
		args: [],
	},
	{
		name: "draft_launch_post",
		description: "Draft a factual, human-voice engineering post for LinkedIn, X, Reddit, or Blog.",
		args: ["project", "platform"],
	},
	{
		name: "capture_decision",
		description: "Record an architectural decision (ADR) in Taku's decisions/ log.",
		args: ["title", "project"],
	},
	{
		name: "weekly_radar_review",
		description: "Scan local dev_roots via projects_scan and summarize active engineering momentum.",
		args: [],
	},
];
