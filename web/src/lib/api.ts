export interface HealthData {
  ok: boolean;
  engine: string;
  vault_path: string;
  pending_approvals: number;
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
  body: string;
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
  platform: ContentPlatform;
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

export type VisualTool = "d2" | "typst" | "freeze" | "takumi";

export interface VisualRenderInput {
  tool: VisualTool;
  project: string;
  name: string;
  source: string;
}

export interface VisualRenderResult {
  status: string;
  source_path: string;
  output_path: string;
  note: string;
}

export interface StoryboardInput {
  project: string;
  title: string;
  hook: string;
  demo_steps: string[];
}

export interface StoryboardResult {
  storyboard_path: string;
  tape_path: string;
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

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; offline: true }
  | { ok: false; offline: false; status: number; error: string };

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const API_BASE = "/api";

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  fetcher: Fetcher = fetch,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetcher(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...init?.headers,
      },
    });
  } catch {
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
  } catch {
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

export function fetchJobs(fetcher?: Fetcher): Promise<ApiResult<JobRun[]>> {
  return requestJson<JobRun[]>("/jobs", { method: "GET" }, fetcher);
}

export function triggerHook(name: string, fetcher?: Fetcher): Promise<ApiResult<JobRun>> {
  return requestJson<JobRun>(`/hooks/${encodeURIComponent(name)}`, { method: "POST" }, fetcher);
}

export function seedDemoWorkspace(fetcher?: Fetcher): Promise<ApiResult<DemoSeedResult>> {
  return requestJson<DemoSeedResult>("/demo/seed", { method: "POST" }, fetcher);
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
    details.push(`Stack: ${repo.tech.join(" · ")}`);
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
