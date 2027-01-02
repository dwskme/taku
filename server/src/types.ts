export interface Health {
	ok: boolean;
	engine: string;
	vault_path: string;
	vault_name?: string;
	sandbox?: boolean;
	pending_approvals: number;
}

export interface ProfileConfig {
	id: string;
	name: string;
	headline: string;
	initials: string;
	handle: string;
	reddit_user: string;
	subreddit: string;
	blog_domain: string;
	site_root?: string;
	brand_kit_path?: string;
}

export interface ProjectConfigOverride {
	persona?: string;
	profile?: Partial<ProfileConfig>;
	site_root?: string;
	brand_kit_path?: string;
}

export interface ProjectLink {
	label: string;
	url: string;
	kind?: string;
}

export interface ProjectRecord {
	slug: string;
	title: string;
	status: string;
	updated: string;
	summary: string;
	repo_path: string;
	repo_url: string;
	demo_url?: string;
	tech: string[];
	latest_tag: string;
	body: string;
	pinned?: boolean;
	tags?: string[];
	links?: ProjectLink[];
	source?: "manual" | "scan";
}

export interface ProjectUpsert {
	slug?: string;
	title?: string;
	status?: string;
	updated?: string;
	summary?: string;
	repo_path?: string;
	repo_url?: string;
	demo_url?: string;
	tech?: string[];
	latest_tag?: string;
	body?: string;
	pinned?: boolean;
	tags?: string[];
	links?: ProjectLink[];
	source?: "manual" | "scan";
}

export type TaskStatus = "backlog" | "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high";

export interface TaskRecord {
	id: string;
	title: string;
	status: TaskStatus;
	project: string;
	tags: string[];
	priority: TaskPriority;
	due?: string;
	notes: string;
	created: string;
	updated: string;
}

export interface TaskCreate {
	title: string;
	status?: TaskStatus;
	project?: string;
	tags?: string[];
	priority?: TaskPriority;
	due?: string;
	notes?: string;
}

export interface TaskUpdate {
	title?: string;
	status?: TaskStatus;
	project?: string;
	tags?: string[];
	priority?: TaskPriority;
	due?: string;
	notes?: string;
}

export type LogLevel = "info" | "warn" | "error";

export interface LogEntry {
	ts: string;
	level: LogLevel;
	source: string;
	task: string;
	msg: string;
	error?: string;
	meta?: Record<string, unknown>;
}

export interface RadarRepo {
	slug: string;
	title: string;
	summary: string;
	repo_path: string;
	tech: string[];
	latest_tag: string;
	recent_commits: string[];
}

export interface RadarScanResult {
	scanned: number;
	repos: RadarRepo[];
}

export type ContentPlatform = "linkedin" | "x" | "reddit" | "blog";

export interface ContentRecord {
	id: string;
	slug: string;
	title: string;
	platform: string;
	status: string;
	created: string;
	updated: string;
	project: string;
	body: string;
	path: string;
}

export interface ContentUpsert {
	slug?: string;
	title: string;
	platform: string;
	status?: string;
	created?: string;
	updated?: string;
	project?: string;
	body?: string;
}

export interface PublishQueuedResponse {
	status: string;
	approval_id: string;
}

export interface ApprovalItem {
	id: string;
	action: string;
	target_path: string;
	payload_json: string;
	requested_by: string;
	status: string;
	created_at: string;
	resolved_at: string;
}

export interface KirokuItem {
	title: string;
	media_type: string;
	status: string;
	progress: string;
}

export interface KirokuStatus {
	available: boolean;
	items: KirokuItem[];
}

export interface FocusItem {
	text: string;
	done: boolean;
}

export interface FocusUpdateRequest {
	text: string;
	new_text?: string;
	done?: boolean;
	toggle?: boolean;
	remove?: boolean;
}

export interface DailyBrief {
	date: string;
	backlog: string[];
	backlog_items: FocusItem[];
	reminders: string[];
	kiroku_count: number;
	pending_approvals: number;
}

export interface ToolStatus {
	name: string;
	category: string;
	installed: boolean;
	path: string;
	installable?: boolean;
	install_cmd?: string;
}

export interface LibraryNote {
	slug: string;
	title: string;
	tags: string[];
	status: string;
	updated: string;
	body: string;
	path: string;
}

export interface LibraryNoteUpsert {
	title: string;
	tags?: string[];
	status?: string;
	updated?: string;
	body?: string;
}

export interface PluginDescriptor {
	id: string;
	name: string;
	version: string;
	source: "builtin" | "vault";
	kind: "adapter" | "mcp-server" | "panel" | "hybrid";
	enabled: boolean;
	available: boolean;
	description: string;
	manifest_path?: string;
	mcp?: {
		command: string;
		args: string[];
		transport: "stdio" | "http";
	};
	endpoints?: string[];
}

export interface DecisionRecord {
	slug: string;
	title: string;
	date: string;
	status: string;
	project: string;
	chosen: string;
	body: string;
	path: string;
}

export interface DecisionCreate {
	slug?: string;
	title: string;
	date?: string;
	status?: string;
	project?: string;
	chosen?: string;
	body?: string;
}

export interface MediaAsset {
	project: string;
	filename: string;
	kind: string;
	path: string;
}

export interface VisualRenderRequest {
	tool: string;
	project: string;
	name: string;
	source: string;
	theme?: "ink" | "paper";
}

export interface MediaRenderRequest {
	project: string;
	tool: "vhs" | "ffmpeg";
	input_file?: string;
	output_file?: string;
}

export interface MediaRenderResult {
	ok: boolean;
	status: "rendered" | "failed" | "missing_cli";
	tool: "vhs" | "ffmpeg";
	output_path: string;
	log_tail: string;
	job: JobRun;
	install_hint?: string;
	error?: string;
}

export interface VisualRenderResult {
	status: string;
	source_path: string;
	output_path: string;
	note: string;
	stderr?: string;
	exit_code?: number;
	error_line?: number;
}

export interface StoryboardBeat {
	time?: string;
	label?: string;
	copy: string;
	cmd?: string;
}

export interface StoryboardRequest {
	project: string;
	title: string;
	hook?: string;
	mode?: "gif" | "video";
	demo_steps?: string[];
	beats?: StoryboardBeat[];
}

export interface StoryboardResult {
	storyboard_path: string;
	tape_path: string;
}

export interface JobRun {
	id: string;
	job_name: string;
	status: string;
	log_tail: string;
	started_at: string;
	finished_at: string;
}

export interface DemoSeedResult {
	ok: boolean;
	seeded: number;
}

export interface VaultRecord {
	id: string;
	kind: string;
	path: string;
	title: string;
	platform: string;
	status: string;
	frontmatter_json: string;
	body: string;
	updated_at: string;
}

export interface SearchHit {
	id: string;
	kind: string;
	path: string;
	title: string;
	status: string;
	snippet: string;
	rank: number;
}

export interface SearchResponse {
	query: string;
	hits: SearchHit[];
}

export interface TakuTomlSettings {
	studio: {
		name: string;
		host: string;
		port: number;
		vault_path: string;
		index_db_path: string;
		vaults?: string[];
	};
	profile: ProfileConfig;
	profiles: ProfileConfig[];
	brand: {
		brand_kit_path: string;
		site_root: string;
	};
	radar: {
		dev_roots: string[];
		ignore_dirs: string[];
	};
	adapters: {
		kiroku_enabled: boolean;
		kiroku_db_path: string;
		apple_reminders_enabled: boolean;
		kept_enabled: boolean;
		kept_url: string;
	};
	tools: Record<string, string>;
}

export interface TakuConfig {
	configPath: string;
	vaultPath: string;
	dbPath: string;
	host: string;
	port: number;
	corsOrigin: string;
	devRoots: string[];
	ignoreDirs: string[];
	siteRoot: string;
	brandKitPath: string;
	kirokuDbPath: string;
	kirokuEnabled: boolean;
	enableReminders: boolean;
	agyBin: string;
}
