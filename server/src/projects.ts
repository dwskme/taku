import type { Database } from "bun:sqlite";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { expandHome } from "./config.ts";
import { upsertRecord } from "./db.ts";
import { type GithubRepoInfo, parseGithubRemoteUrl, viewGithubRepo } from "./github.ts";
import { listDecisions } from "./labs.ts";
import { radarRepoToProject, scanRepoDir } from "./radar.ts";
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
	listProjects,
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
	const existing = slugOverride?.trim() ? getProject(vaultPath, slugOverride.trim()) : null;
	const resolvedTitle = draft?.title?.trim() || existing?.title || "";
	if (!resolvedTitle) {
		throw new BadRequestError("Project title is required");
	}
	const slug = slugOverride?.trim() || draft.slug?.trim() || sanitizeSlug(resolvedTitle);
	validateSlug(slug);

	const record: ProjectRecord = {
		slug,
		title: resolvedTitle,
		status: draft.status?.trim() || existing?.status || "active",
		updated: draft.updated?.trim() || new Date().toISOString().slice(0, 10),
		summary: draft.summary !== undefined ? draft.summary : (existing?.summary ?? ""),
		repo_path: draft.repo_path !== undefined ? draft.repo_path : (existing?.repo_path ?? ""),
		repo_url: draft.repo_url !== undefined ? draft.repo_url : (existing?.repo_url ?? ""),
		demo_url: draft.demo_url !== undefined ? draft.demo_url : (existing?.demo_url ?? ""),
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
		source: draft.source ?? existing?.source ?? "manual",
	};

	const absRepoDir = record.repo_path.trim() ? expandHome(record.repo_path.trim()) : "";
	if (absRepoDir && existsSync(absRepoDir)) {
		try {
			if (statSync(absRepoDir).isDirectory()) {
				const scanned = scanRepoDir(absRepoDir, basename(absRepoDir));
				if (scanned) {
					if (!record.summary.trim() && scanned.summary) {
						record.summary = scanned.summary;
					}
					if (record.tech.length === 0 && scanned.tech.length > 0) {
						record.tech = scanned.tech;
					}
					if (!record.latest_tag.trim() && scanned.latest_tag) {
						record.latest_tag = scanned.latest_tag;
					}
					if (!record.body.trim()) {
						const scannedProj = radarRepoToProject(scanned);
						if (scannedProj.body.trim()) {
							record.body = scannedProj.body;
						}
					}
				}
			}
		} catch {
			// Ignore unreadable repo directory during save.
		}
	}

	writeProject(vaultPath, record);
	upsertRecord(db, projectToVaultRecord(record));
	return record;
}

function readRepoFileExcerpt(absDir: string, candidates: string[], maxChars: number): string {
	for (const candidate of candidates) {
		const full = join(absDir, candidate);
		if (!existsSync(full)) continue;
		try {
			const raw = readFileSync(full, "utf8").trim();
			if (!raw) continue;
			return raw.length > maxChars ? raw.slice(0, maxChars) : raw;
		} catch {
			return "";
		}
	}
	return "";
}

export function readProjectGrounding(vaultPath: string, slug: string): string {
	validateSlug(slug);
	const project = getProject(vaultPath, slug);
	if (!project || !project.repo_path?.trim()) return "";

	const headerLines = [`# ${project.title}`];
	if (project.summary.trim()) headerLines.push(`Summary: ${project.summary.trim()}`);
	if (project.tech.length > 0) headerLines.push(`Tech: ${project.tech.join(", ")}`);
	if (project.latest_tag.trim()) headerLines.push(`Latest tag: ${project.latest_tag.trim()}`);

	const sections: string[] = [headerLines.join("\n")];
	const absDir = expandHome(project.repo_path.trim());

	if (existsSync(absDir)) {
		const readme = readRepoFileExcerpt(absDir, ["README.md", "readme.md", "Readme.md"], 2000);
		if (readme) sections.push(`## README\n${readme}`);

		const changelog = readRepoFileExcerpt(absDir, ["CHANGELOG.md", "changelog.md"], 1000);
		if (changelog) sections.push(`## CHANGELOG\n${changelog}`);

		const manifest = readRepoFileExcerpt(
			absDir,
			["package.json", "Cargo.toml", "pyproject.toml"],
			1000,
		);
		if (manifest) sections.push(`## Manifest\n${manifest}`);

		if (existsSync(join(absDir, ".git"))) {
			const commitsRes = runGitCmd(absDir, ["log", "-n", "8", "--oneline"]);
			if (commitsRes.ok && commitsRes.out) {
				sections.push(`## Recent Commits\n${commitsRes.out}`);
			}
		}
	}

	const combined = sections.join("\n\n");
	return combined.length > 5000 ? combined.slice(0, 5000) : combined;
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

export interface ProjectGitDiff {
	available: boolean;
	branch: string;
	commits: string[];
	diff: string;
	reason?: string;
}

export interface WeeklyDigest {
	week_start: string;
	week_end: string;
	done_tasks: TaskRecord[];
	recent_posts: ContentRecord[];
	recent_commits: Array<{ project: string; commit: string }>;
	markdown: string;
}

function runGitCmd(repoDir: string, args: string[], timeoutMs = 3_000): { ok: boolean; out: string } {
	try {
		const proc = Bun.spawnSync(["git", "-C", repoDir, ...args], {
			stdout: "pipe",
			stderr: "pipe",
			timeout: timeoutMs,
		});
		return {
			ok: proc.exitCode === 0,
			out: new TextDecoder().decode(proc.stdout).trim(),
		};
	} catch {
		return { ok: false, out: "" };
	}
}

export function getProjectGitDiff(vaultPath: string, slug: string): ProjectGitDiff {
	const project = getProject(vaultPath, slug);
	if (!project) {
		throw new NotFoundError(`Project not found: ${slug}`);
	}
	if (!project.repo_path) {
		return { available: false, branch: "", commits: [], diff: "", reason: "No local repo_path set" };
	}
	const absDir = expandHome(project.repo_path);
	if (!existsSync(join(absDir, ".git"))) {
		return {
			available: false,
			branch: "",
			commits: [],
			diff: "",
			reason: "Directory is not a git repository",
		};
	}

	const branchRes = runGitCmd(absDir, ["rev-parse", "--abbrev-ref", "HEAD"]);
	const logRes = runGitCmd(absDir, ["log", "-n", "10", "--oneline"]);
	let diffRes = runGitCmd(absDir, ["diff"]);
	if (!diffRes.out) {
		diffRes = runGitCmd(absDir, ["diff", "HEAD~1..HEAD"]);
	}
	if (!diffRes.out) {
		diffRes = runGitCmd(absDir, ["show", "--stat", "-p", "HEAD"]);
	}

	const commits = logRes.out
		? logRes.out
				.split(/\r?\n/)
				.map((l) => l.trim())
				.filter(Boolean)
		: [];
	const diff =
		diffRes.out.length > 24_000
			? `${diffRes.out.slice(0, 24_000)}\n\n... (diff truncated)`
			: diffRes.out;

	return {
		available: true,
		branch: branchRes.out || "main",
		commits,
		diff,
	};
}

export interface WeeklyDigestOptions {
	days?: number;
	project?: string;
	showAll?: boolean;
}

export function buildWeeklyDigest(
	vaultPath: string,
	opts?: WeeklyDigestOptions,
): WeeklyDigest & { days: number; truncated_commits: number } {
	const rawDays = Number(opts?.days ?? 7);
	const days = Number.isFinite(rawDays) ? Math.min(Math.max(Math.round(rawDays), 1), 90) : 7;
	const projectFilter = opts?.project?.trim() || "";
	const showAll = Boolean(opts?.showAll);

	const now = new Date();
	const weekEnd = now.toISOString().slice(0, 10);
	const startDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
	const weekStart = startDate.toISOString().slice(0, 10);

	const doneTasks = listTasks(vaultPath, { status: "done" }).filter(
		(t) => !projectFilter || t.project === projectFilter,
	);
	const recentPosts = listContent(vaultPath)
		.filter((p) => !projectFilter || p.project === projectFilter)
		.sort((a, b) => (b.updated || b.created || "").localeCompare(a.updated || a.created || ""))
		.slice(0, 15);

	const recentCommits: Array<{ project: string; commit: string }> = [];
	const projects = listProjects(vaultPath).filter(
		(p) => !projectFilter || p.slug === projectFilter,
	);
	for (const proj of projects) {
		if (!proj.repo_path) continue;
		const absDir = expandHome(proj.repo_path);
		if (!existsSync(join(absDir, ".git"))) continue;
		const res = runGitCmd(absDir, [
			"log",
			`--since=${days} days ago`,
			"-n",
			showAll ? "50" : "10",
			"--oneline",
		]);
		if (!res.ok || !res.out) continue;
		for (const line of res.out.split(/\r?\n/).filter(Boolean)) {
			recentCommits.push({ project: proj.slug, commit: line.trim() });
		}
	}

	const visibleCommits = showAll ? recentCommits : recentCommits.slice(0, 15);
	const truncatedCommits = Math.max(0, recentCommits.length - visibleCommits.length);

	const mdLines = [
		`# Weekly Ship Digest (${weekStart} to ${weekEnd}, ${days}d${projectFilter ? `, ${projectFilter}` : ""})`,
		"",
	];
	mdLines.push(`## Completed Tasks (${doneTasks.length})`);
	if (doneTasks.length === 0) {
		mdLines.push("- No tasks marked done yet.");
	} else {
		for (const t of doneTasks.slice(0, 15)) {
			mdLines.push(`- ${t.title}${t.project ? ` (\`${t.project}\`)` : ""}`);
		}
	}
	mdLines.push("", `## Recent Drafts & Posts (${recentPosts.length})`);
	if (recentPosts.length === 0) {
		mdLines.push("- No recent posts.");
	} else {
		for (const p of recentPosts.slice(0, 10)) {
			mdLines.push(`- **${p.title}** (\`${p.platform}\` · ${p.status})`);
		}
	}
	mdLines.push("", `## Recent Commits (${recentCommits.length})`);
	if (recentCommits.length === 0) {
		mdLines.push(`- No commits recorded in local project repos over the last ${days} days.`);
	} else {
		for (const c of visibleCommits) {
			mdLines.push(`- \`${c.project}\`: ${c.commit}`);
		}
		if (truncatedCommits > 0) {
			mdLines.push(
				"",
				`_Showing ${visibleCommits.length} of ${recentCommits.length} commits. Toggle "Show all" to expand._`,
			);
		}
	}

	return {
		week_start: weekStart,
		week_end: weekEnd,
		days,
		truncated_commits: truncatedCommits,
		done_tasks: doneTasks,
		recent_posts: recentPosts,
		recent_commits: recentCommits,
		markdown: `${mdLines.join("\n")}\n`,
	};
}
