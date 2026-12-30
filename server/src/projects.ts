import type { Database } from "bun:sqlite";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expandHome } from "./config.ts";
import { upsertRecord } from "./db.ts";
import { type GithubRepoInfo, parseGithubRemoteUrl, viewGithubRepo } from "./github.ts";
import { listDecisions } from "./labs.ts";
import { listTasks } from "./tasks.ts";
import type {
	ContentRecord,
	DecisionRecord,
	ProjectRecord,
	ProjectUpsert,
	TaskRecord,
} from "./types.ts";
import {
	BadRequestError,
	getProject,
	listContent,
	NotFoundError,
	projectToVaultRecord,
	sanitizeSlug,
	validateSlug,
	writeProject,
} from "./vault.ts";

export interface ProjectWorkspace {
	project: ProjectRecord;
	readme_markdown: string;
	posts: ContentRecord[];
	tasks: TaskRecord[];
	decisions: DecisionRecord[];
	github?: GithubRepoInfo;
}

export function createOrUpdateProject(
	vaultPath: string,
	db: Database,
	slugOverride: string,
	draft: ProjectUpsert,
): ProjectRecord {
	if (!draft?.title?.trim()) {
		throw new BadRequestError("Project title is required");
	}
	const slug = slugOverride?.trim() || draft.slug?.trim() || sanitizeSlug(draft.title);
	validateSlug(slug);

	const existing = getProject(vaultPath, slug);
	const record: ProjectRecord = {
		slug,
		title: draft.title.trim(),
		status: draft.status?.trim() || existing?.status || "active",
		updated: draft.updated?.trim() || new Date().toISOString().slice(0, 10),
		summary: draft.summary !== undefined ? draft.summary : (existing?.summary ?? ""),
		repo_path: draft.repo_path !== undefined ? draft.repo_path : (existing?.repo_path ?? ""),
		repo_url: draft.repo_url !== undefined ? draft.repo_url : (existing?.repo_url ?? ""),
		tech: Array.isArray(draft.tech) ? draft.tech : (existing?.tech ?? []),
		latest_tag: draft.latest_tag !== undefined ? draft.latest_tag : (existing?.latest_tag ?? ""),
		body: draft.body !== undefined ? draft.body : (existing?.body ?? ""),
		pinned: draft.pinned !== undefined ? Boolean(draft.pinned) : (existing?.pinned ?? false),
		tags: Array.isArray(draft.tags)
			? draft.tags.map((t) => String(t).trim()).filter(Boolean)
			: (existing?.tags ?? []),
		links: Array.isArray(draft.links)
			? draft.links
					.filter((l) => l && typeof l.url === "string" && l.url.trim())
					.map((l) => ({
						label: String(l.label || l.url).trim(),
						url: String(l.url).trim(),
						...(l.kind ? { kind: String(l.kind).trim() } : {}),
					}))
			: (existing?.links ?? []),
	};

	writeProject(vaultPath, record);
	upsertRecord(db, projectToVaultRecord(record));
	return record;
}

function readLocalReadme(repoPath: string): string {
	if (!repoPath) return "";
	const absDir = expandHome(repoPath);
	if (!existsSync(absDir)) return "";
	for (const candidate of ["README.md", "readme.md", "Readme.md"]) {
		const full = join(absDir, candidate);
		if (existsSync(full)) {
			try {
				return readFileSync(full, "utf8");
			} catch {
				return "";
			}
		}
	}
	return "";
}

export function getProjectWorkspace(vaultPath: string, slug: string): ProjectWorkspace {
	const project = getProject(vaultPath, slug);
	if (!project) {
		throw new NotFoundError(`Project not found: ${slug}`);
	}

	const readmeMarkdown = readLocalReadme(project.repo_path);
	const posts = listContent(vaultPath).filter(
		(c) =>
			c.project.toLowerCase() === slug.toLowerCase() ||
			c.slug.toLowerCase().includes(slug.toLowerCase()),
	);
	const tasks = listTasks(vaultPath, { project: slug });
	const decisions = listDecisions(vaultPath).filter(
		(d) => d.project.toLowerCase() === slug.toLowerCase(),
	);

	let github: GithubRepoInfo | undefined;
	const ghSlugFromUrl = project.repo_url ? parseGithubRemoteUrl(project.repo_url) : null;
	if (ghSlugFromUrl) {
		github = viewGithubRepo({ repo: ghSlugFromUrl });
	} else if (project.repo_path && existsSync(expandHome(project.repo_path))) {
		github = viewGithubRepo({ path: project.repo_path });
	}

	return {
		project,
		readme_markdown: readmeMarkdown,
		posts,
		tasks,
		decisions,
		...(github ? { github } : {}),
	};
}
