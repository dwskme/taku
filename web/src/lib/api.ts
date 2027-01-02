export interface HealthData {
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

export interface ProfileResponse {
  profile: ProfileConfig;
  personas: ProfileConfig[];
  project_override: boolean;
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
  tech?: string[];
  latest_tag?: string;
  pinned?: boolean;
  tags?: string[];
  links?: ProjectLink[];
  body: string;
}

export interface ProjectUpsert {
  slug?: string;
  title: string;
  status?: string;
  summary?: string;
  repo_path?: string;
  repo_url?: string;
  tech?: string[];
  pinned?: boolean;
  tags?: string[];
  links?: ProjectLink[];
  body?: string;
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

export interface TaskUpsert {
  title: string;
  status?: TaskStatus;
  project?: string;
  tags?: string[];
  priority?: TaskPriority;
  due?: string;
  notes?: string;
}

export interface ProjectWorkspaceResponse {
  project: ProjectRecord;
  readme_markdown: string;
  posts: ContentRecord[];
  tasks: TaskRecord[];
  decisions: DecisionRecord[];
  github?: GitHubRepoInfo;
}

export interface LogEntry {
  ts: string;
  level: "info" | "warn" | "error";
  source: string;
  task: string;
  msg: string;
  error?: string;
  meta?: Record<string, unknown>;
}

export interface LogsResponse {
  entries: LogEntry[];
  total: number;
  error_count: number;
  warn_count: number;
}

export interface TemplateRecord {
  slug: string;
  name: string;
  platform: string;
  description?: string;
  body: string;
  builtin?: boolean;
  path?: string;
}

export interface ContentLintResult {
  words: number;
  reading_minutes: number;
  warnings: string[];
  ai_cliches: string[];
  vale_used: boolean;
}

export interface RssFeed {
  id?: string;
  url: string;
  title?: string;
  added?: string;
}

export interface RssItem {
  title: string;
  link: string;
  published?: string;
  feed_title?: string;
  feed_url?: string;
  summary?: string;
}

export interface SnippetRecord {
  slug: string;
  title: string;
  kind?: string;
  tags?: string[];
  body: string;
  path?: string;
}

export interface GraphNode {
  id: string;
  title: string;
  kind: string;
  path: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  kind: string;
}

export interface VaultGraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
  backlinks: Record<string, string[]>;
}

export interface ProjectGitDiffResponse {
  available: boolean;
  reason?: string;
  branch?: string;
  commits?: string[];
  diff?: string;
}

export interface WeeklyDigestResponse {
  week_start: string;
  week_end: string;
  days?: number;
  truncated_commits?: number;
  done_tasks: TaskRecord[];
  recent_posts: ContentRecord[];
  recent_commits: Array<{ project?: string; commit?: string } | string>;
  markdown: string;
}

export interface GitHubSyncBoardResponse {
  ok: boolean;
  synced?: number;
  total?: number;
  error?: string;
}

export interface QueueJob {
  id: string;
  request_id?: string;
  kind: "ai" | "cli" | "visual" | "media" | "sync";
  title: string;
  project?: string;
  status:
    | "queued"
    | "running"
    | "awaiting_callback"
    | "verified_done"
    | "done"
    | "failed"
    | "error"
    | "canceled"
    | "timed_out";
  started_at: string;
  finished_at?: string;
  duration_ms?: number;
  http_status?: number;
  exit_code?: number;
  artifact_path?: string;
  cancelable?: boolean;
  detail?: string;
}

export type GenerateKitMood =
  | "ship-log"
  | "story"
  | "contrarian"
  | "technical"
  | "calm"
  | "show-hn";

export interface GenerateKitInput {
  thought: string;
  project?: string;
  mood: GenerateKitMood;
  platform?: string;
  create_tasks?: boolean;
  use_ai?: boolean;
}

export interface GenerateKitResult {
  ok?: boolean;
  title: string;
  platform: string;
  mood: string;
  project?: string;
  tags: string[];
  markdown?: string;
  body: string;
  suggested_tasks: Array<{ title: string; priority?: TaskPriority; tags?: string[] }>;
  created_tasks?: TaskRecord[];
  used_ai?: boolean;
}

export interface RadarRepo {
  slug: string;
  name?: string;
  title?: string;
  path?: string;
  repo_path?: string;
  summary: string;
  tech: string[];
  recent_commits?: string[];
  commits?: string[];
  latest_commit?: string;
  pinned?: boolean;
  status?: string;
  latest_tag?: string;
}

export interface RadarScanResult {
  scanned: number;
  repos: RadarRepo[];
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

export type ContentPlatform = "linkedin" | "x" | "reddit" | "blog";

export interface ContentRecord {
  id: string;
  slug: string;
  title: string;
  platform: string;
  status: string;
  project?: string;
  updated?: string;
  path?: string;
  body: string;
  raw?: string;
}

export interface ContentDraftInput {
  id?: string;
  slug: string;
  title: string;
  platform: string;
  status: string;
  project?: string;
  body: string;
}

export interface PublishQueueResult {
  status: string;
  approval_id: string | number;
}

export interface ApprovalItem {
  id: string | number;
  action: string;
  status: string;
  target_path?: string;
  target?: string;
  summary?: string;
  requested_by?: string;
  payload_json?: string;
  created_at?: string;
  resolved_at?: string;
}

export interface KirokuItem {
  title: string;
  media_type: string;
  status: string;
  progress: string;
}

export interface KirokuResponse {
  available: boolean;
  items: KirokuItem[];
}

export interface FocusItem {
  text: string;
  done: boolean;
}

export interface DailyBrief {
  date: string;
  backlog: string[];
  backlog_items?: FocusItem[];
  reminders: string[];
  kiroku_count: number;
  pending_approvals: number;
}

export interface DailyFocusInput {
  text: string;
  done?: boolean;
  toggle?: boolean;
}

export interface ToolStatus {
  name: string;
  category: string;
  installed: boolean;
  path: string;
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

export interface DecisionInput {
  slug?: string;
  title: string;
  project: string;
  chosen: string;
  status?: string;
  body: string;
}

export interface MediaAsset {
  project: string;
  filename: string;
  kind: string;
  path: string;
}

export type VisualTool = "d2" | "typst" | "freeze" | "takumi" | "svg" | "canvas";

export interface VisualRenderInput {
  tool: VisualTool;
  project: string;
  name: string;
  source: string;
  theme?: "ink" | "paper";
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

export interface StoryboardBeatInput {
  time: string;
  label: string;
  copy: string;
  cmd?: string;
}

export interface StoryboardInput {
  project: string;
  title: string;
  hook: string;
  demo_steps: string[];
  mode?: "gif" | "video";
  beats?: StoryboardBeatInput[];
}

export interface StoryboardResult {
  storyboard_path: string;
  tape_path: string;
}

export interface MediaRenderInput {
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

export interface JobRun {
  id: string | number;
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

export interface LibraryNote {
  slug: string;
  title: string;
  url?: string;
  tags?: string[];
  status?: string;
  updated?: string;
  path: string;
  body: string;
  raw?: string;
}

export interface LibraryNoteInput {
  slug?: string;
  title: string;
  url?: string;
  tags?: string[];
  status?: string;
  body: string;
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

export interface SettingsResponse {
  path: string;
  exists?: boolean;
  settings: TakuTomlSettings;
}

export interface PluginDescriptor {
  id: string;
  name: string;
  kind?: string;
  version?: string;
  description?: string;
  enabled?: boolean;
  status?: string;
  source?: string;
  manifest_path?: string;
  capabilities?: string[];
}

export interface PluginCatalogEntry {
  id: string;
  name: string;
  kind?: string;
  stage: "experimental" | "coming_soon";
  description: string;
  template?: Record<string, unknown>;
}

export interface PluginsResponse {
  plugins: PluginDescriptor[];
  catalog?: PluginCatalogEntry[];
  mcp_config_snippet?: Record<string, unknown>;
}

export type AiTier = "auto" | "instant" | "local" | "pro";
export type AiEffort = "low" | "medium" | "high";

export interface AiPromptInput {
  prompt: string;
  context?: string;
  project?: string;
  mode?: "ask" | "draft" | "brief" | "review";
  tier?: AiTier;
  ollama_model?: string;
  effort?: AiEffort;
}

export interface AiToolEvent {
  name: string;
  icon?: string;
  status: "running" | "done" | "verified_done" | "no_op" | "failed";
  summary?: string;
  artifact_path?: string;
  request_id?: string;
}

export interface StreamCallbacks {
  onStart?: (data: Record<string, unknown>) => void;
  onTool?: (tool: AiToolEvent) => void;
  onChunk?: (text: string) => void;
  onDone?: (data: Record<string, unknown>) => void;
  onError?: (message: string) => void;
}

export interface GitHubTopic {
  name: string;
}

export interface GitHubIssue {
  number: number;
  title: string;
  state: string;
  url?: string;
  labels?: Array<{ name: string } | string>;
  updatedAt?: string;
}

export interface GitHubRepoInfo {
  available: boolean;
  reason?: string;
  repo?: string;
  name?: string;
  nameWithOwner?: string;
  description?: string;
  homepageUrl?: string;
  url?: string;
  visibility?: string;
  stargazerCount?: number;
  defaultBranch?: string;
  defaultBranchRef?: { name: string } | null;
  latestRelease?: string | { tagName?: string; name?: string; url?: string } | null;
  topics?: string[];
  repositoryTopics?: Array<GitHubTopic | string> | null;
  openIssuesCount?: number;
}

export interface GitHubRepoEditInput {
  repo: string;
  description?: string;
  homepage?: string;
  add_topics?: string[];
  remove_topics?: string[];
}

export interface GitHubIssueCreateInput {
  repo: string;
  title: string;
  body?: string;
  labels?: string[];
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; offline: true; aborted?: false }
  | { ok: false; offline: false; aborted: true; status: 0; error: string }
  | { ok: false; offline: false; aborted?: false; status: number; error: string };

export function createSerialQueue() {
  let chain: Promise<unknown> = Promise.resolve();
  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      const run = chain.then(task, task);
      chain = run.catch(() => undefined);
      return run;
    },
  };
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const API_BASE = "/api";

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  fetcher: Fetcher = fetch,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    const cleanPath = path.startsWith("/api/") ? path.slice(4) : path;
    res = await fetcher(`${API_BASE}${cleanPath}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...init?.headers,
      },
    });
  } catch (err) {
    if ((err instanceof Error && err.name === "AbortError") || init?.signal?.aborted) {
      return {
        ok: false,
        offline: false,
        aborted: true,
        status: 0,
        error: "Request aborted",
      };
    }
    return { ok: false, offline: true };
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok) {
    // Vite dev proxy returns 500/502/504 without JSON when 127.0.0.1:4177 is unreachable;
    // static preview returns 404 HTML. Treat both as offline.
    if (
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504 ||
      ((res.status === 500 || res.status === 404) && !contentType.includes("application/json"))
    ) {
      return { ok: false, offline: true };
    }
    const text = await res.text().catch(() => "");
    return {
      ok: false,
      offline: false,
      status: res.status,
      error: text.trim() || res.statusText || "Request failed",
    };
  }

  try {
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err) {
    if ((err instanceof Error && err.name === "AbortError") || init?.signal?.aborted) {
      return {
        ok: false,
        offline: false,
        aborted: true,
        status: 0,
        error: "Request aborted",
      };
    }
    return { ok: false, offline: true };
  }
}

export function fetchHealth(fetcher?: Fetcher): Promise<ApiResult<HealthData>> {
  return requestJson<HealthData>("/health", { method: "GET" }, fetcher);
}

export function fetchProjects(fetcher?: Fetcher): Promise<ApiResult<ProjectRecord[]>> {
  return requestJson<ProjectRecord[]>("/projects", { method: "GET" }, fetcher);
}

export function scanRadar(fetcher?: Fetcher): Promise<ApiResult<RadarScanResult>> {
  return requestJson<RadarScanResult>("/radar/scan", { method: "POST" }, fetcher);
}

export function searchVault(q: string, fetcher?: Fetcher): Promise<ApiResult<SearchResponse>> {
  const qs = encodeURIComponent(q);
  return requestJson<SearchResponse>(`/search?q=${qs}`, { method: "GET" }, fetcher);
}

export function fetchContent(
  platform?: string,
  status?: string,
  fetcher?: Fetcher,
): Promise<ApiResult<ContentRecord[]>> {
  const params = new URLSearchParams();
  if (platform && platform !== "all") params.set("platform", platform);
  if (status && status !== "all") params.set("status", status);
  const query = params.toString();
  return requestJson<ContentRecord[]>(
    query ? `/content?${query}` : "/content",
    { method: "GET" },
    fetcher,
  );
}

export function saveContent(
  draft: ContentDraftInput,
  fetcher?: Fetcher,
): Promise<ApiResult<ContentRecord>> {
  const payload = {
    slug: draft.slug,
    title: draft.title,
    platform: draft.platform,
    status: draft.status,
    project: draft.project ?? "",
    body: draft.body,
  };
  const path = draft.id ? `/content/${encodeURIComponent(draft.id)}` : "/content";
  return requestJson<ContentRecord>(
    path,
    {
      method: draft.id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    fetcher,
  );
}

export function queuePublishSite(
  id: string,
  fetcher?: Fetcher,
): Promise<ApiResult<PublishQueueResult>> {
  return requestJson<PublishQueueResult>(
    `/content/${encodeURIComponent(id)}/publish-site`,
    { method: "POST" },
    fetcher,
  );
}

export function fetchApprovals(fetcher?: Fetcher): Promise<ApiResult<ApprovalItem[]>> {
  return requestJson<ApprovalItem[]>("/approvals", { method: "GET" }, fetcher);
}

export function approveItem(
  id: string | number,
  fetcher?: Fetcher,
): Promise<ApiResult<ApprovalItem>> {
  return requestJson<ApprovalItem>(
    `/approvals/${encodeURIComponent(String(id))}/approve`,
    { method: "POST" },
    fetcher,
  );
}

export function rejectItem(
  id: string | number,
  fetcher?: Fetcher,
): Promise<ApiResult<ApprovalItem>> {
  return requestJson<ApprovalItem>(
    `/approvals/${encodeURIComponent(String(id))}/reject`,
    { method: "POST" },
    fetcher,
  );
}

export function fetchDaily(fetcher?: Fetcher): Promise<ApiResult<DailyBrief>> {
  return requestJson<DailyBrief>("/daily", { method: "GET" }, fetcher);
}

export function toggleOrAddFocus(
  text: string,
  toggle = false,
  fetcher?: Fetcher,
): Promise<ApiResult<DailyBrief>> {
  return requestJson<DailyBrief>(
    "/daily/focus",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, toggle }),
    },
    fetcher,
  );
}

export function fetchKiroku(fetcher?: Fetcher): Promise<ApiResult<KirokuResponse>> {
  return requestJson<KirokuResponse>("/kiroku", { method: "GET" }, fetcher);
}

export function fetchToolsStatus(fetcher?: Fetcher): Promise<ApiResult<ToolStatus[]>> {
  return requestJson<ToolStatus[]>("/tools/status", { method: "GET" }, fetcher);
}

export function fetchDecisions(fetcher?: Fetcher): Promise<ApiResult<DecisionRecord[]>> {
  return requestJson<DecisionRecord[]>("/decisions", { method: "GET" }, fetcher);
}

export function createDecision(
  input: DecisionInput,
  fetcher?: Fetcher,
): Promise<ApiResult<DecisionRecord>> {
  return requestJson<DecisionRecord>(
    "/decisions",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: input.slug ?? slugifyTitle(input.title),
        title: input.title,
        project: input.project,
        chosen: input.chosen,
        status: input.status ?? "accepted",
        body: input.body,
      }),
    },
    fetcher,
  );
}

export function fetchMedia(fetcher?: Fetcher): Promise<ApiResult<MediaAsset[]>> {
  return requestJson<MediaAsset[]>("/media", { method: "GET" }, fetcher);
}

export function renderVisual(
  input: VisualRenderInput,
  fetcher?: Fetcher,
): Promise<ApiResult<VisualRenderResult>> {
  return requestJson<VisualRenderResult>(
    "/visual/render",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function createStoryboard(
  input: StoryboardInput,
  fetcher?: Fetcher,
): Promise<ApiResult<StoryboardResult>> {
  return requestJson<StoryboardResult>(
    "/media/storyboard",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function renderMediaAsset(
  input: MediaRenderInput,
  fetcher?: Fetcher,
): Promise<ApiResult<MediaRenderResult>> {
  return requestJson<MediaRenderResult>(
    "/media/render",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function fetchJobs(fetcher?: Fetcher): Promise<ApiResult<JobRun[]>> {
  return requestJson<JobRun[]>("/jobs", { method: "GET" }, fetcher);
}

export function triggerHook(name: string, fetcher?: Fetcher): Promise<ApiResult<JobRun>> {
  return requestJson<JobRun>(`/hooks/${encodeURIComponent(name)}`, { method: "POST" }, fetcher);
}

export function seedDemoWorkspace(fetcher?: Fetcher): Promise<ApiResult<DemoSeedResult>> {
  return requestJson<DemoSeedResult>("/demo/seed", { method: "POST" }, fetcher);
}

export function deleteContent(id: string, fetcher?: Fetcher): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/content/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function updateFocusItem(
  oldText: string,
  newText: string,
  done?: boolean,
  fetcher?: Fetcher,
): Promise<ApiResult<DailyBrief>> {
  return requestJson<DailyBrief>(
    "/daily/focus",
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: oldText, new_text: newText, done }),
    },
    fetcher,
  );
}

export function deleteFocusItem(text: string, fetcher?: Fetcher): Promise<ApiResult<DailyBrief>> {
  return requestJson<DailyBrief>(
    "/daily/focus",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    },
    fetcher,
  );
}

export function fetchLibrary(fetcher?: Fetcher): Promise<ApiResult<LibraryNote[]>> {
  return requestJson<LibraryNote[]>("/library", { method: "GET" }, fetcher);
}

export function fetchLibraryNote(slug: string, fetcher?: Fetcher): Promise<ApiResult<LibraryNote>> {
  return requestJson<LibraryNote>(
    `/library/${encodeURIComponent(slug)}`,
    { method: "GET" },
    fetcher,
  );
}

export function saveLibraryNote(
  slug: string,
  input: LibraryNoteInput,
  fetcher?: Fetcher,
): Promise<ApiResult<LibraryNote>> {
  return requestJson<LibraryNote>(
    `/library/${encodeURIComponent(slug)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function deleteLibraryNote(
  slug: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/library/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function fetchProfile(
  params?: { project?: string; persona?: string },
  fetcher?: Fetcher,
): Promise<ApiResult<ProfileResponse>> {
  const qs = new URLSearchParams();
  if (params?.project) qs.set("project", params.project);
  if (params?.persona) qs.set("persona", params.persona);
  const query = qs.toString();
  return requestJson<ProfileResponse>(
    `/profile${query ? `?${query}` : ""}`,
    { method: "GET" },
    fetcher,
  );
}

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

export interface McpCatalogResponse {
  tools: McpToolDescriptor[];
  playbooks: McpPlaybookDescriptor[];
  counts: { tools: number; playbooks: number };
}

export interface ReindexResponse {
  ok: boolean;
  indexed: number;
  ts: string;
}

export function fetchMcpCatalog(fetcher?: Fetcher): Promise<ApiResult<McpCatalogResponse>> {
  return requestJson<McpCatalogResponse>("/mcp/catalog", { method: "GET" }, fetcher);
}

export function triggerVaultReindex(fetcher?: Fetcher): Promise<ApiResult<ReindexResponse>> {
  return requestJson<ReindexResponse>("/reindex", { method: "POST" }, fetcher);
}
export function fetchSettings(fetcher?: Fetcher): Promise<ApiResult<SettingsResponse>> {
  return requestJson<SettingsResponse>("/settings", { method: "GET" }, fetcher);
}

export function saveSettings(
  settings: Partial<TakuTomlSettings>,
  fetcher?: Fetcher,
): Promise<ApiResult<SettingsResponse>> {
  return requestJson<SettingsResponse>(
    "/settings",
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    },
    fetcher,
  );
}

export function fetchPlugins(fetcher?: Fetcher): Promise<ApiResult<PluginsResponse>> {
  return requestJson<PluginsResponse>("/plugins", { method: "GET" }, fetcher);
}

async function consumeSsePost(
  path: string,
  body: unknown,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (signal?.aborted) return;
    callbacks.onError?.(
      err instanceof Error ? err.message : "Backend offline. Start taku-backend on 127.0.0.1:4177.",
    );
    return;
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      const text = await res.text().catch(() => "");
      if (text.trim()) msg = text.trim();
    }
    callbacks.onError?.(msg);
    return;
  }

  if (!res.body) {
    callbacks.onDone?.({});
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let currentEvent = "message";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        if (!line) {
          currentEvent = "message";
          continue;
        }
        if (line.startsWith("event:")) {
          currentEvent = line.slice(6).trim();
          continue;
        }
        if (line.startsWith("data:")) {
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(payloadStr) as Record<string, unknown>;
          } catch {
            parsed = { text: payloadStr };
          }

          if (currentEvent === "start") {
            callbacks.onStart?.(parsed);
          } else if (currentEvent === "tool") {
            const rawStatus = parsed.status;
            const status: AiToolEvent["status"] =
              rawStatus === "verified_done" ||
              rawStatus === "no_op" ||
              rawStatus === "failed" ||
              rawStatus === "done" ||
              rawStatus === "running"
                ? rawStatus
                : "running";
            callbacks.onTool?.({
              name: typeof parsed.name === "string" ? parsed.name : "tool",
              icon: typeof parsed.icon === "string" ? parsed.icon : undefined,
              status,
              summary: typeof parsed.summary === "string" ? parsed.summary : undefined,
              artifact_path:
                typeof parsed.artifact_path === "string" ? parsed.artifact_path : undefined,
              request_id: typeof parsed.request_id === "string" ? parsed.request_id : undefined,
            });
          } else if (
            currentEvent === "chunk" ||
            currentEvent === "log" ||
            currentEvent === "output"
          ) {
            const text =
              typeof parsed.text === "string"
                ? parsed.text
                : typeof parsed.line === "string"
                  ? `${parsed.line}\n`
                  : "";
            if (text) callbacks.onChunk?.(text);
          } else if (currentEvent === "error") {
            callbacks.onError?.(
              typeof parsed.error === "string" ? parsed.error : "Stream error occurred",
            );
          } else if (currentEvent === "done") {
            callbacks.onDone?.(parsed);
          }
        }
      }
    }
  } catch (err) {
    if (!signal?.aborted) {
      callbacks.onError?.(err instanceof Error ? err.message : "Stream interrupted");
    }
  }
}

export function streamAiPrompt(
  input: AiPromptInput,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  return consumeSsePost("/ai/prompt", input, callbacks, signal);
}

export function streamToolInstall(
  name: string,
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  return consumeSsePost(`/tools/${encodeURIComponent(name)}/install`, {}, callbacks, signal);
}

export function fetchGitHubRepo(
  params: { repo?: string; path?: string },
  fetcher?: Fetcher,
): Promise<ApiResult<GitHubRepoInfo>> {
  const qs = new URLSearchParams();
  if (params.repo) qs.set("repo", params.repo);
  if (params.path) qs.set("path", params.path);
  return requestJson<GitHubRepoInfo>(`/github/repo?${qs.toString()}`, { method: "GET" }, fetcher);
}

export interface GitHubRepoPatchResponse {
  ok: boolean;
  repo: string;
  details?: GitHubRepoInfo;
  error?: string;
}

export interface GitHubIssueCreateResponse {
  ok: boolean;
  repo: string;
  url?: string;
  number?: number;
  error?: string;
}

export function patchGitHubRepo(
  input: GitHubRepoEditInput,
  fetcher?: Fetcher,
): Promise<ApiResult<GitHubRepoPatchResponse>> {
  return requestJson<GitHubRepoPatchResponse>(
    "/github/repo",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function fetchGitHubIssues(
  repo: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ available?: boolean; issues: GitHubIssue[] } | GitHubIssue[]>> {
  const qs = new URLSearchParams({ repo });
  return requestJson<{ available?: boolean; issues: GitHubIssue[] } | GitHubIssue[]>(
    `/github/issues?${qs.toString()}`,
    { method: "GET" },
    fetcher,
  );
}

export function createGitHubIssue(
  input: GitHubIssueCreateInput,
  fetcher?: Fetcher,
): Promise<ApiResult<GitHubIssueCreateResponse>> {
  return requestJson<GitHubIssueCreateResponse>(
    "/github/issues",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function closeGitHubIssue(
  repo: string,
  issueNumber: number,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/github/issues/${encodeURIComponent(String(issueNumber))}/close`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repo }),
    },
    fetcher,
  );
}

export function fetchLogs(
  params?: { level?: string; source?: string; q?: string; limit?: number },
  fetcher?: Fetcher,
): Promise<ApiResult<LogsResponse>> {
  const qs = new URLSearchParams();
  if (params?.level) qs.set("level", params.level);
  if (params?.source) qs.set("source", params.source);
  if (params?.q) qs.set("q", params.q);
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<LogsResponse>(`/logs${suffix}`, { method: "GET" }, fetcher);
}

export function clearLogs(fetcher?: Fetcher): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>("/logs", { method: "DELETE" }, fetcher);
}

export function createProject(
  input: ProjectUpsert,
  fetcher?: Fetcher,
): Promise<ApiResult<ProjectRecord>> {
  return requestJson<ProjectRecord>(
    "/projects",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function updateProject(
  slug: string,
  input: Partial<ProjectUpsert>,
  fetcher?: Fetcher,
): Promise<ApiResult<ProjectRecord>> {
  return requestJson<ProjectRecord>(
    `/projects/${encodeURIComponent(slug)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function deleteProject(
  slug: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/projects/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function fetchProjectWorkspace(
  slug: string,
  fetcher?: Fetcher,
): Promise<ApiResult<ProjectWorkspaceResponse>> {
  return requestJson<ProjectWorkspaceResponse>(
    `/projects/${encodeURIComponent(slug)}/workspace`,
    { method: "GET" },
    fetcher,
  );
}

export function fetchTasks(
  params?: { project?: string; status?: string; tag?: string },
  fetcher?: Fetcher,
): Promise<ApiResult<TaskRecord[]>> {
  const qs = new URLSearchParams();
  if (params?.project) qs.set("project", params.project);
  if (params?.status) qs.set("status", params.status);
  if (params?.tag) qs.set("tag", params.tag);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestJson<TaskRecord[]>(`/tasks${suffix}`, { method: "GET" }, fetcher);
}

export function createTask(input: TaskUpsert, fetcher?: Fetcher): Promise<ApiResult<TaskRecord>> {
  return requestJson<TaskRecord>(
    "/tasks",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function updateTask(
  id: string,
  input: Partial<TaskUpsert>,
  fetcher?: Fetcher,
): Promise<ApiResult<TaskRecord>> {
  return requestJson<TaskRecord>(
    `/tasks/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function deleteTask(id: string, fetcher?: Fetcher): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/tasks/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function createPlugin(
  input: Record<string, unknown>,
  fetcher?: Fetcher,
): Promise<ApiResult<PluginDescriptor>> {
  return requestJson<PluginDescriptor>(
    "/plugins",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function togglePlugin(
  id: string,
  enabled: boolean,
  fetcher?: Fetcher,
): Promise<ApiResult<PluginDescriptor>> {
  return requestJson<PluginDescriptor>(
    `/plugins/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    },
    fetcher,
  );
}

export function deletePlugin(id: string, fetcher?: Fetcher): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/plugins/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function fetchTemplates(fetcher?: Fetcher): Promise<ApiResult<TemplateRecord[]>> {
  return requestJson<TemplateRecord[]>("/templates", { method: "GET" }, fetcher);
}

export function saveTemplate(
  input: { slug?: string; name: string; platform: string; description?: string; body: string },
  fetcher?: Fetcher,
): Promise<ApiResult<TemplateRecord>> {
  return requestJson<TemplateRecord>(
    "/templates",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function deleteTemplate(
  slug: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/templates/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function lintContent(
  body: string,
  title?: string,
  platform?: string,
  fetcher?: Fetcher,
): Promise<ApiResult<ContentLintResult>> {
  return requestJson<ContentLintResult>(
    "/content/lint",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body, title, platform }),
    },
    fetcher,
  );
}

export function clipUrl(
  url: string,
  tags?: string[],
  fetcher?: Fetcher,
): Promise<ApiResult<LibraryNote>> {
  return requestJson<LibraryNote>(
    "/library/clip",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, tags }),
    },
    fetcher,
  );
}

export function fetchRssFeeds(fetcher?: Fetcher): Promise<ApiResult<RssFeed[]>> {
  return requestJson<RssFeed[]>("/rss", { method: "GET" }, fetcher);
}

export function addRssFeed(
  url: string,
  title?: string,
  fetcher?: Fetcher,
): Promise<ApiResult<RssFeed>> {
  return requestJson<RssFeed>(
    "/rss",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, title }),
    },
    fetcher,
  );
}

export function deleteRssFeed(id: string, fetcher?: Fetcher): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/rss/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function fetchRssItems(
  fetcher?: Fetcher,
): Promise<ApiResult<{ items: RssItem[] } | RssItem[]>> {
  return requestJson<{ items: RssItem[] } | RssItem[]>("/rss/items", { method: "GET" }, fetcher);
}

export function fetchSnippets(fetcher?: Fetcher): Promise<ApiResult<SnippetRecord[]>> {
  return requestJson<SnippetRecord[]>("/snippets", { method: "GET" }, fetcher);
}

export function saveSnippet(
  input: { slug?: string; title: string; kind?: string; tags?: string[]; body: string },
  fetcher?: Fetcher,
): Promise<ApiResult<SnippetRecord>> {
  return requestJson<SnippetRecord>(
    "/snippets",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function deleteSnippet(
  slug: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean }>> {
  return requestJson<{ ok: boolean }>(
    `/snippets/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function fetchVaultGraph(fetcher?: Fetcher): Promise<ApiResult<VaultGraphResponse>> {
  return requestJson<VaultGraphResponse>("/graph", { method: "GET" }, fetcher);
}

export function fetchProjectGitDiff(
  slug: string,
  fetcher?: Fetcher,
): Promise<ApiResult<ProjectGitDiffResponse>> {
  return requestJson<ProjectGitDiffResponse>(
    `/projects/${encodeURIComponent(slug)}/git-diff`,
    { method: "GET" },
    fetcher,
  );
}

export function fetchWeeklyDigest(
  opts?: { days?: number; project?: string; show_all?: boolean },
  fetcher?: Fetcher,
): Promise<ApiResult<WeeklyDigestResponse>> {
  const qs = new URLSearchParams();
  if (opts?.days) qs.set("days", String(opts.days));
  if (opts?.project) qs.set("project", opts.project);
  if (opts?.show_all) qs.set("show_all", "true");
  const query = qs.toString();
  return requestJson<WeeklyDigestResponse>(
    `/digest/weekly${query ? `?${query}` : ""}`,
    { method: "GET" },
    fetcher,
  );
}

export function syncGitHubBoard(
  repo: string,
  fetcher?: Fetcher,
): Promise<ApiResult<GitHubSyncBoardResponse>> {
  return requestJson<GitHubSyncBoardResponse>(
    "/github/sync-board",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repo }),
    },
    fetcher,
  );
}

export function fetchQueue(
  fetcher?: Fetcher,
): Promise<
  ApiResult<{ items?: QueueJob[]; jobs?: QueueJob[]; active_count?: number } | QueueJob[]>
> {
  return requestJson<{ items?: QueueJob[]; jobs?: QueueJob[]; active_count?: number } | QueueJob[]>(
    "/queue",
    { method: "GET" },
    fetcher,
  );
}

export function cancelQueueJobApi(
  id: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean; item: QueueJob }>> {
  return requestJson<{ ok: boolean; item: QueueJob }>(
    `/queue/${encodeURIComponent(id)}/cancel`,
    { method: "POST" },
    fetcher,
  );
}

export function clearQueueApi(
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean; cleared: number; remaining: number }>> {
  return requestJson<{ ok: boolean; cleared: number; remaining: number }>(
    "/queue",
    { method: "DELETE" },
    fetcher,
  );
}

export function importGitProject(
  input: { git_url: string; title?: string; slug?: string; summary?: string },
  fetcher?: Fetcher,
): Promise<ApiResult<ProjectRecord>> {
  return requestJson<ProjectRecord>(
    "/projects/import-git",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function deleteDecision(
  slug: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean; path: string }>> {
  return requestJson<{ ok: boolean; path: string }>(
    `/decisions/${encodeURIComponent(slug)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function deleteMediaFile(
  project: string,
  filename: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean; path: string }>> {
  return requestJson<{ ok: boolean; path: string }>(
    `/media/file/${encodeURIComponent(project)}/${encodeURIComponent(filename)}`,
    { method: "DELETE" },
    fetcher,
  );
}

export function renameMediaFile(
  project: string,
  filename: string,
  newFilename: string,
  fetcher?: Fetcher,
): Promise<ApiResult<{ ok: boolean; old_path: string; path: string; filename: string }>> {
  return requestJson<{ ok: boolean; old_path: string; path: string; filename: string }>(
    `/media/file/${encodeURIComponent(project)}/${encodeURIComponent(filename)}`,
    { method: "PATCH", body: JSON.stringify({ new_filename: newFilename }) },
    fetcher,
  );
}

export async function fetchMediaFileText(
  project: string,
  filename: string,
  fetcher: Fetcher = fetch,
): Promise<ApiResult<string>> {
  try {
    const res = await fetcher(mediaFileUrl(project, filename), { method: "GET" });
    if (!res.ok) {
      return {
        ok: false,
        offline: false,
        status: res.status,
        error: res.statusText || "Failed to read file",
      };
    }
    return { ok: true, data: await res.text() };
  } catch {
    return { ok: false, offline: true };
  }
}

export function generateKit(
  input: GenerateKitInput,
  fetcher?: Fetcher,
): Promise<ApiResult<GenerateKitResult>> {
  return requestJson<GenerateKitResult>(
    "/ai/generate-kit",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
    fetcher,
  );
}

export function mediaFileUrl(project: string, filename: string): string {
  return `${API_BASE}/media/file/${encodeURIComponent(project)}/${encodeURIComponent(filename)}`;
}

export function mediaFileUrlFromPath(path: string): string | null {
  const match = path.match(/(?:^|\/)media\/([^/]+)\/([^/]+)$/);
  if (!match) return null;
  return mediaFileUrl(match[1], match[2]);
}

export function repoDisplayName(repo: RadarRepo): string {
  return repo.name || repo.title || repo.slug;
}

export function repoLatestCommit(repo: RadarRepo): string {
  return repo.latest_commit || repo.recent_commits?.[0] || repo.commits?.[0] || "";
}

export function slugifyTitle(title: string): string {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || "untitled-draft";
}

export function contentRecordToMarkdown(item: ContentRecord): string {
  if (item.raw?.trim()) return item.raw;
  const safeTitle = (item.title || item.slug).replace(/"/g, '\\"');
  const projectLine = item.project ? `\nproject: "${item.project}"` : "";
  return `---
title: "${safeTitle}"
platform: "${item.platform || "linkedin"}"
status: "${item.status || "draft"}"${projectLine}
---

${item.body.trim()}`;
}

export function formatCopyBundle(
  platform: ContentPlatform,
  title: string,
  body: string,
  xThread: string[],
): string {
  const cleanBody = body.trim();
  if (platform === "x") {
    return xThread.map((post, idx) => `${idx + 1}/${xThread.length} ${post}`).join("\n\n");
  }
  if (platform === "reddit") {
    return `${title.trim() || "Untitled"}\n\n${cleanBody}`;
  }
  if (platform === "blog") {
    return `# ${title.trim() || "Untitled"}\n\n${cleanBody}`;
  }
  return cleanBody;
}

export function buildProjectDraft(repo: RadarRepo): string {
  const title = repoDisplayName(repo).replace(/"/g, '\\"');
  const summary = repo.summary.trim() || "Local-first engineering project.";
  const latestCommit = repoLatestCommit(repo);
  const details: string[] = [];

  if (repo.tech.length > 0) {
    details.push(`Stack: ${repo.tech.join(", ")}`);
  }
  if (repo.latest_tag) {
    details.push(`Latest tag: ${repo.latest_tag}`);
  }
  if (latestCommit) {
    details.push(`Recent commit: ${latestCommit}`);
  }

  const metaBlock = details.length > 0 ? `\n\n${details.join("\n")}` : "";

  return `---
title: "${title}"
platform: "linkedin"
status: "draft"
project: "${repo.slug}"
---

${summary}${metaBlock}

Honest limit: [add one concrete trade-off before publishing]`;
}

export interface TonePreset {
  slug: string;
  name: string;
  visual_theme: "ink" | "paper";
  summary: string;
  prompt: string;
  source: "builtin" | "vault";
}

export async function fetchTones(): Promise<ApiResult<TonePreset[]>> {
  return requestJson<TonePreset[]>("/tones");
}

export async function saveTone(
  slug: string,
  payload: Omit<TonePreset, "slug" | "source">,
): Promise<ApiResult<TonePreset>> {
  return requestJson<TonePreset>(`/tones/${encodeURIComponent(slug)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function deleteTone(slug: string): Promise<ApiResult<{ deleted: string }>> {
  return requestJson<{ deleted: string }>(`/tones/${encodeURIComponent(slug)}`, {
    method: "DELETE",
  });
}

export type AiProviderKind =
  | "instant"
  | "ollama"
  | "mlx-serve"
  | "rapid-mlx"
  | "lmstudio"
  | "agy"
  | "claude"
  | "codex"
  | "openai-compat"
  | (string & {});

export interface AiProviderProfile {
  id: string;
  name: string;
  kind: "builtin" | "local-http" | "openai-compat" | "cli";
  base_url: string;
  default_model: string;
  api_key_env: string;
  temperature: number;
  max_tokens: number;
  timeout_ms: number;
  enabled: boolean;
}

export type AiTaskKind =
  | "triage"
  | "draft"
  | "critique"
  | "diagram"
  | "video_script"
  | "log_fix"
  | "research";

export interface AiRoutingPolicy {
  active_provider: AiProviderKind;
  active_model: string;
  endpoints: {
    ollama: string;
    mlx_serve: string;
    rapid_mlx: string;
  };
  providers: AiProviderProfile[];
  matrix: Record<AiTaskKind, { provider: AiProviderKind; model: string; hint: string }>;
  thresholds: {
    max_local_chars: number;
    auto_escalate_to_pro: boolean;
    daily_pro_calls_cap: number;
  };
}

export interface ModelDiscoveryResult {
  ok: boolean;
  models: string[];
  latency_ms: number;
  detail: string;
}

export interface ProviderTestResult {
  ok: boolean;
  latency_ms: number;
  reply_preview: string;
  error?: string;
}

export interface Mcp2CliReport {
  mcp2cli_installed: boolean;
  install_hint: string;
  commands: Array<{ id: string; label: string; command: string; token_saving_note: string }>;
}

export interface CslAuditReport {
  ok: boolean;
  csl_installed: boolean;
  checks: Array<{ id: string; label: string; status: "ok" | "warn" | "fail"; detail: string }>;
}

export async function discoverProviderModels(id: string): Promise<ApiResult<ModelDiscoveryResult>> {
  return requestJson<ModelDiscoveryResult>(`/ai/providers/${encodeURIComponent(id)}/models`, {
    method: "POST",
  });
}

export async function testProviderCompletion(
  id: string,
  override?: { model?: string; base_url?: string },
  fetcher?: Fetcher,
): Promise<ApiResult<ProviderTestResult>> {
  return requestJson<ProviderTestResult>(
    `/ai/providers/${encodeURIComponent(id)}/test`,
    {
      method: "POST",
      ...(override
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(override),
          }
        : {}),
    },
    fetcher,
  );
}

export async function fetchMcp2CliCommands(): Promise<ApiResult<Mcp2CliReport>> {
  return requestJson<Mcp2CliReport>("/security/mcp2cli");
}

export async function runCslPolicyAudit(): Promise<ApiResult<CslAuditReport>> {
  return requestJson<CslAuditReport>("/security/csl-audit");
}

export interface TaskTreeStep {
  id: string;
  label: string;
  model_tier: "instant" | "local-small" | "pro";
  status: "done" | "needs_human" | "pending" | "skipped";
  detail: string;
  requires_human?: boolean;
  choices?: string[];
}

export interface TaskTreeResult {
  task_id: string;
  task_title: string;
  branch: "draft" | "adr" | "release" | "general";
  status: "completed" | "awaiting_human";
  steps: TaskTreeStep[];
  artifact_path?: string;
  human_prompt?: string;
  choices?: string[];
  token_estimate: number;
}

export async function runTaskTree(
  id: string,
  opts?: { decision?: "approve" | "mark_done" | "skip"; note?: string },
): Promise<ApiResult<TaskTreeResult>> {
  return requestJson<TaskTreeResult>(`/tasks/${encodeURIComponent(id)}/run-tree`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(opts ?? {}),
  });
}

export interface RadarCandidate {
  repo: RadarRepo;
  already_imported: boolean;
  duplicate_of?: string;
  ignored: boolean;
}

export async function discoverRadarCandidates(): Promise<
  ApiResult<{ candidates: RadarCandidate[]; ignored: string[] }>
> {
  return requestJson("/radar/discover", { method: "POST" });
}

export async function importSelectedRadar(payload: {
  slugs: string[];
  ignore_slugs?: string[];
}): Promise<ApiResult<{ ok: boolean; imported: number; ignored: string[] }>> {
  return requestJson("/radar/import-selected", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function fetchIgnoredRadar(): Promise<ApiResult<{ ignored: string[] }>> {
  return requestJson("/radar/ignored");
}

export async function ignoreRadarRepos(slugs: string[]): Promise<ApiResult<{ ignored: string[] }>> {
  return requestJson("/radar/ignored", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slugs }),
  });
}

export async function unignoreRadarRepo(slug: string): Promise<ApiResult<{ ignored: string[] }>> {
  return requestJson(`/radar/ignored/${encodeURIComponent(slug)}`, { method: "DELETE" });
}

export interface AiProbeResult {
  provider: AiProviderKind;
  available: boolean;
  mode: "local-builtin" | "http" | "cli";
  detail: string;
}

export async function fetchAiRouting(): Promise<ApiResult<AiRoutingPolicy>> {
  return requestJson<AiRoutingPolicy>("/ai/routing");
}

export async function saveAiRouting(
  patch: Partial<AiRoutingPolicy>,
): Promise<ApiResult<AiRoutingPolicy>> {
  return requestJson<AiRoutingPolicy>("/ai/routing", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export async function probeAiProviders(): Promise<
  ApiResult<{ ok: boolean; results: AiProbeResult[] }>
> {
  return requestJson<{ ok: boolean; results: AiProbeResult[] }>("/ai/probe", {
    method: "POST",
  });
}

export interface LaunchKitResult {
  project: string;
  title: string;
  commits: string[];
  linkedin: string;
  x_thread: string[];
  reddit: string;
  changelog: string[];
}

export interface AutoAdrResult {
  project: string;
  title: string;
  markdown: string;
  saved?: DecisionRecord;
}

export interface LogAnalysisResult {
  total_entries: number;
  error_count: number;
  warn_count: number;
  top_source: string;
  top_pattern: string;
  summary: string;
  actions: string[];
  ai_prompt: string;
}

export interface MorningTriageResult {
  date: string;
  pending_approvals: number;
  top_three: Array<{ source: "focus" | "task" | "approval"; title: string; project?: string }>;
  note: string;
}

export interface CampaignBundleResult {
  project: string;
  filename: string;
  markdown: string;
  counts: { drafts: number; decisions: number; tasks: number };
}

export async function generateLaunchKit(payload: {
  project: string;
  commits?: string[];
}): Promise<ApiResult<LaunchKitResult>> {
  return requestJson<LaunchKitResult>("/workflows/launch-kit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function generateAutoAdr(payload: {
  project: string;
  title?: string;
  context?: string;
  save?: boolean;
}): Promise<ApiResult<AutoAdrResult>> {
  return requestJson<AutoAdrResult>("/workflows/auto-adr", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function fetchLogAnalysis(): Promise<ApiResult<LogAnalysisResult>> {
  return requestJson<LogAnalysisResult>("/workflows/log-analysis");
}

export async function fetchMorningTriage(): Promise<ApiResult<MorningTriageResult>> {
  return requestJson<MorningTriageResult>("/workflows/morning-triage");
}

export async function fetchCampaignBundle(slug: string): Promise<ApiResult<CampaignBundleResult>> {
  return requestJson<CampaignBundleResult>(
    `/workflows/campaign-bundle/${encodeURIComponent(slug)}`,
  );
}

export interface ObsidianBacklink {
  path: string;
  title: string;
  kind: "content" | "library";
}

export interface ConflictCheckResult {
  conflict: boolean;
  disk_mtime_ms: number;
  disk_preview?: string;
}

export async function fetchObsidianBacklinks(slug: string): Promise<ApiResult<ObsidianBacklink[]>> {
  return requestJson<ObsidianBacklink[]>(`/obsidian/backlinks/${encodeURIComponent(slug)}`);
}

export async function checkObsidianConflict(
  path: string,
  clientMtimeMs: number,
): Promise<ApiResult<ConflictCheckResult>> {
  return requestJson<ConflictCheckResult>("/obsidian/check-conflict", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path, client_mtime_ms: clientMtimeMs }),
  });
}

export interface GitWorktreeItem {
  path: string;
  head: string;
  branch: string;
}

export async function fetchProjectWorktrees(
  slug: string,
): Promise<ApiResult<{ project: string; worktrees: GitWorktreeItem[] }>> {
  return requestJson<{ project: string; worktrees: GitWorktreeItem[] }>(
    `/projects/${encodeURIComponent(slug)}/worktrees`,
  );
}

export async function queueGithubRelease(payload: {
  project: string;
  tag: string;
  commits?: string[];
  notes?: string;
}): Promise<ApiResult<{ ok: boolean; notes: string }>> {
  return requestJson<{ ok: boolean; notes: string }>("/github/release/queue", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export interface PublisherAdapter {
  id: string;
  name: string;
  kind: "local" | "webhook" | "mcp-token";
  requires_approval: true;
  requires_token: boolean;
  hint: string;
}

export async function fetchBridgeAdapters(): Promise<ApiResult<PublisherAdapter[]>> {
  return requestJson<PublisherAdapter[]>("/bridge/adapters");
}

export async function queueBridgePublish(payload: {
  adapter_id: string;
  target: string;
  title: string;
  body: string;
}): Promise<ApiResult<{ ok: boolean; approval: ApprovalItem }>> {
  return requestJson<{ ok: boolean; approval: ApprovalItem }>("/bridge/publish", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export interface TakuPluginManifest {
  id: string;
  name: string;
  version: string;
  kind: string;
  description: string;
  command?: string;
  args?: string[];
  hints: string[];
  templates: Array<{ name: string; description: string; prompt: string }>;
  examples: Array<{ label: string; input: string }>;
}

export async function fetchPluginManifests(): Promise<ApiResult<TakuPluginManifest[]>> {
  return requestJson<TakuPluginManifest[]>("/plugins/manifests");
}

export async function validatePluginToml(
  toml: string,
): Promise<ApiResult<{ ok: boolean; manifest: TakuPluginManifest }>> {
  return requestJson<{ ok: boolean; manifest: TakuPluginManifest }>("/plugins/manifests/validate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ toml }),
  });
}

export interface VisualPresetSummary {
  id: string;
  name: string;
  tool: "takumi" | "typst" | "d2" | "mermaid";
  dimensions: string;
  extension: string;
  hint: string;
}

export async function fetchVisualPresets(): Promise<ApiResult<VisualPresetSummary[]>> {
  return requestJson<VisualPresetSummary[]>("/visual/presets");
}

export async function renderVisualPreset(payload: {
  preset_id: string;
  title: string;
  subtitle?: string;
  theme?: "ink" | "paper";
}): Promise<ApiResult<{ preset_id: string; tool: string; source: string; filename: string }>> {
  return requestJson<{ preset_id: string; tool: string; source: string; filename: string }>(
    "/visual/presets/render",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
}

export interface VideoStylePreset {
  id: string;
  name: string;
  duration_sec: number;
  engine: "vhs" | "hyperframes" | "ffmpeg";
  hint: string;
  beats: Array<{ time: string; label: string; copy: string }>;
}

export async function fetchMediaStyles(): Promise<ApiResult<VideoStylePreset[]>> {
  return requestJson<VideoStylePreset[]>("/media/styles");
}

export async function generateVoiceoverScript(payload: {
  title: string;
  beats: Array<{ time: string; label: string; copy: string }>;
}): Promise<ApiResult<{ markdown: string; estimated_sec: number; word_count: number }>> {
  return requestJson<{ markdown: string; estimated_sec: number; word_count: number }>(
    "/media/voiceover-script",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
}

export async function fetchHybridSearch(query: string): Promise<
  ApiResult<{
    query: string;
    engine: "fts5" | "qmd+fts5";
    qmd_available: boolean;
    hits: SearchHit[];
  }>
> {
  return requestJson(`/library/hybrid-search?q=${encodeURIComponent(query)}`);
}

export async function fetchGraphStats(): Promise<
  ApiResult<{
    nodes: number;
    edges: number;
    top_nodes: Array<{ id: string; label: string; degree: number }>;
  }>
> {
  return requestJson("/graph/stats");
}

export async function ingestLibraryText(payload: {
  title: string;
  source_url?: string;
  text: string;
  tags?: string[];
}): Promise<ApiResult<{ ok: boolean; note: LibraryNote }>> {
  return requestJson("/library/ingest", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export interface ProseLintPack {
  id: string;
  name: string;
  description: string;
  banned_phrases: string[];
  max_sentence_words: number;
}

export async function fetchLintPacks(): Promise<ApiResult<ProseLintPack[]>> {
  return requestJson<ProseLintPack[]>("/customization/lint-packs");
}

export async function runPackLint(
  text: string,
  pack: string,
): Promise<ApiResult<{ pack: string; issues: string[]; passed: boolean }>> {
  return requestJson("/customization/lint", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, pack }),
  });
}

export async function exportPortableConfig(): Promise<ApiResult<Record<string, unknown>>> {
  return requestJson("/customization/export");
}

export interface DoctorCheck {
  id: string;
  label: string;
  status: "ok" | "warn" | "error";
  detail: string;
}

export interface DoctorReport {
  ok: boolean;
  checks: DoctorCheck[];
  summary: string;
}

export async function fetchVaultDoctor(): Promise<ApiResult<DoctorReport>> {
  return requestJson<DoctorReport>("/doctor");
}

export interface PlaybookDefinition {
  id: string;
  name: string;
  description: string;
  requires_approval: boolean;
  steps: Array<{ id: string; check: string; on_yes: string; on_no: string }>;
}

export async function fetchPlaybooks(): Promise<ApiResult<PlaybookDefinition[]>> {
  return requestJson<PlaybookDefinition[]>("/playbooks");
}

export async function routePlaybook(
  id: string,
  answers: Record<string, boolean>,
): Promise<
  ApiResult<{ playbook: string; path: string[]; next_action: string; requires_approval: boolean }>
> {
  return requestJson(`/playbooks/${encodeURIComponent(id)}/route`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ answers }),
  });
}

export interface OnboardingStatus {
  ready: boolean;
  steps: Array<{ id: string; label: string; ok: boolean; detail: string; fallback: string }>;
}

export async function fetchOnboardingStatus(): Promise<ApiResult<OnboardingStatus>> {
  return requestJson<OnboardingStatus>("/onboarding/status");
}

export async function createBackupSnapshot(): Promise<
  ApiResult<{
    ok: boolean;
    schema_version: 1;
    created_at: string;
    file_count: number;
    snapshot_path: string;
  }>
> {
  return requestJson("/backup/snapshot", { method: "POST" });
}

export interface TokenLedger {
  date: string;
  daily_token_cap: number;
  kill_switch: boolean;
  total_in: number;
  total_out: number;
  calls: number;
  recent: Array<{ ts: string; provider: string; tokens_in: number; tokens_out: number }>;
}

export async function fetchTokenLedger(): Promise<ApiResult<TokenLedger>> {
  return requestJson<TokenLedger>("/security/tokens");
}

export async function updateTokenLimits(limits: {
  daily_token_cap?: number;
  kill_switch?: boolean;
}): Promise<ApiResult<TokenLedger>> {
  return requestJson<TokenLedger>("/security/tokens/limits", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(limits),
  });
}

export async function fetchMcpPermissions(): Promise<
  ApiResult<
    Array<{ name: string; category: string; tier: "read" | "local-write" | "external-gated" }>
  >
> {
  return requestJson("/security/mcp-permissions");
}
