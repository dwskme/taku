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

export function repoDisplayName(repo: RadarRepo): string {
  return repo.name || repo.title || repo.slug;
}

export function repoLatestCommit(repo: RadarRepo): string {
  return repo.latest_commit || repo.recent_commits?.[0] || repo.commits?.[0] || "";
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
