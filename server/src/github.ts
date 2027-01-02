import { existsSync } from "node:fs";
import { expandHome } from "./config.ts";
import { createTask, listTasks } from "./tasks.ts";
import { BadRequestError, sanitizeSlug } from "./vault.ts";

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const TOPIC_PATTERN = /^[a-z0-9][a-z0-9-]{0,49}$/;

export interface GithubRepoInfo {
	available: boolean;
	reason?: string;
	repo?: string;
	name?: string;
	nameWithOwner?: string;
	description?: string;
	homepageUrl?: string;
	topics?: string[];
	visibility?: string;
	defaultBranch?: string;
	stargazerCount?: number;
	latestRelease?: string;
	url?: string;
	openIssuesCount?: number;
}

export interface GithubIssueItem {
	number: number;
	title: string;
	state: string;
	url: string;
	labels: string[];
	updatedAt: string;
	body?: string;
}

export interface GithubIssuesResponse {
	available: boolean;
	reason?: string;
	repo?: string;
	issues: GithubIssueItem[];
}

export function parseGithubRemoteUrl(remoteUrl: string): string | null {
	const trimmed = remoteUrl.trim();
	const sshMatch = trimmed.match(/^git@github\.com:([^/]+\/[^/]+?)(?:\.git)?$/i);
	if (sshMatch && REPO_PATTERN.test(sshMatch[1])) {
		return sshMatch[1];
	}
	const httpsMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i);
	if (httpsMatch && REPO_PATTERN.test(httpsMatch[1])) {
		return httpsMatch[1];
	}
	return null;
}

export function resolveGithubRepoSlug(input: {
	repo?: string;
	path?: string;
}): { repo: string } | { error: string } {
	const rawRepo = input.repo?.trim();
	if (rawRepo) {
		if (!REPO_PATTERN.test(rawRepo)) {
			return { error: `Invalid GitHub repo format (expected owner/name): ${rawRepo}` };
		}
		return { repo: rawRepo };
	}

	const rawPath = input.path?.trim();
	if (!rawPath) {
		return { error: "Provide either repo (owner/name) or path (local git repo path)" };
	}

	const absPath = expandHome(rawPath);
	if (!existsSync(absPath)) {
		return { error: `Local repository path does not exist: ${rawPath}` };
	}

	try {
		const proc = Bun.spawnSync(["git", "-C", absPath, "remote", "get-url", "origin"], {
			stdout: "pipe",
			stderr: "pipe",
			timeout: 2_000,
		});
		if (proc.exitCode !== 0) {
			return { error: "No git origin remote configured for this repository" };
		}
		const remoteUrl = new TextDecoder().decode(proc.stdout).trim();
		const parsed = parseGithubRemoteUrl(remoteUrl);
		if (!parsed) {
			return { error: `Origin remote is not a GitHub repository: ${remoteUrl}` };
		}
		return { repo: parsed };
	} catch (e) {
		return { error: `Failed to inspect git remote: ${(e as Error).message}` };
	}
}

function runGh(args: string[], timeoutMs = 8_000): { ok: boolean; stdout: string; stderr: string } {
	if (!Bun.which("gh")) {
		return { ok: false, stdout: "", stderr: "gh CLI is not installed on PATH" };
	}
	try {
		const proc = Bun.spawnSync(["gh", ...args], {
			stdout: "pipe",
			stderr: "pipe",
			timeout: timeoutMs,
		});
		const stdout = new TextDecoder().decode(proc.stdout).trim();
		const stderr = new TextDecoder().decode(proc.stderr).trim();
		return { ok: proc.exitCode === 0, stdout, stderr };
	} catch (e) {
		return { ok: false, stdout: "", stderr: (e as Error).message };
	}
}

export function viewGithubRepo(input: { repo?: string; path?: string }): GithubRepoInfo {
	const resolved = resolveGithubRepoSlug(input);
	if ("error" in resolved) {
		return { available: false, reason: resolved.error };
	}

	const fields = [
		"name",
		"nameWithOwner",
		"description",
		"homepageUrl",
		"repositoryTopics",
		"visibility",
		"defaultBranchRef",
		"stargazerCount",
		"latestRelease",
		"url",
		"issues",
	].join(",");

	const res = runGh(["repo", "view", resolved.repo, "--json", fields], 6_000);
	if (!res.ok) {
		return {
			available: false,
			repo: resolved.repo,
			reason: res.stderr || "gh repo view failed (check gh auth status)",
		};
	}

	try {
		const data = JSON.parse(res.stdout) as {
			name?: string;
			nameWithOwner?: string;
			description?: string;
			homepageUrl?: string;
			repositoryTopics?: Array<{ name?: string }> | null;
			visibility?: string;
			defaultBranchRef?: { name?: string } | null;
			stargazerCount?: number;
			latestRelease?: { tagName?: string } | null;
			url?: string;
			issues?: { totalCount?: number } | null;
		};

		const topics = Array.isArray(data.repositoryTopics)
			? data.repositoryTopics.map((t) => t?.name ?? "").filter(Boolean)
			: [];

		return {
			available: true,
			repo: data.nameWithOwner || resolved.repo,
			name: data.name || resolved.repo.split("/")[1] || "",
			nameWithOwner: data.nameWithOwner || resolved.repo,
			description: data.description ?? "",
			homepageUrl: data.homepageUrl ?? "",
			topics,
			visibility: data.visibility ?? "",
			defaultBranch: data.defaultBranchRef?.name ?? "",
			stargazerCount: data.stargazerCount ?? 0,
			latestRelease: data.latestRelease?.tagName ?? "",
			url: data.url ?? `https://github.com/${resolved.repo}`,
			openIssuesCount: data.issues?.totalCount ?? 0,
		};
	} catch {
		return {
			available: false,
			repo: resolved.repo,
			reason: "Failed to parse gh repo view JSON output",
		};
	}
}

export function editGithubRepo(input: {
	repo?: string;
	path?: string;
	description?: string;
	homepage?: string;
	add_topics?: string[];
	remove_topics?: string[];
}): { ok: boolean; repo?: string; details?: GithubRepoInfo; error?: string } {
	const resolved = resolveGithubRepoSlug(input);
	if ("error" in resolved) {
		throw new BadRequestError(resolved.error);
	}

	const args = ["repo", "edit", resolved.repo];
	let hasMutation = false;

	if (input.description !== undefined) {
		args.push("--description", String(input.description));
		hasMutation = true;
	}
	if (input.homepage !== undefined) {
		args.push("--homepage", String(input.homepage));
		hasMutation = true;
	}
	if (Array.isArray(input.add_topics)) {
		for (const raw of input.add_topics) {
			const topic = String(raw).trim().toLowerCase();
			if (!topic) continue;
			if (!TOPIC_PATTERN.test(topic)) {
				throw new BadRequestError(`Invalid GitHub topic: ${raw}`);
			}
			args.push("--add-topic", topic);
			hasMutation = true;
		}
	}
	if (Array.isArray(input.remove_topics)) {
		for (const raw of input.remove_topics) {
			const topic = String(raw).trim().toLowerCase();
			if (!topic) continue;
			if (!TOPIC_PATTERN.test(topic)) {
				throw new BadRequestError(`Invalid GitHub topic: ${raw}`);
			}
			args.push("--remove-topic", topic);
			hasMutation = true;
		}
	}

	if (!hasMutation) {
		throw new BadRequestError(
			"Provide at least one field to edit (description, homepage, add_topics, remove_topics)",
		);
	}

	const res = runGh(args, 8_000);
	if (!res.ok) {
		return { ok: false, repo: resolved.repo, error: res.stderr || "gh repo edit failed" };
	}

	return {
		ok: true,
		repo: resolved.repo,
		details: viewGithubRepo({ repo: resolved.repo }),
	};
}

export function listGithubIssues(input: {
	repo?: string;
	path?: string;
	state?: string;
	limit?: number;
}): GithubIssuesResponse {
	const resolved = resolveGithubRepoSlug(input);
	if ("error" in resolved) {
		return { available: false, reason: resolved.error, issues: [] };
	}

	const state =
		input.state === "closed" || input.state === "all" || input.state === "open"
			? input.state
			: "open";
	const limit = Math.min(Math.max(Number(input.limit) || 20, 1), 50);

	const res = runGh(
		[
			"issue",
			"list",
			"-R",
			resolved.repo,
			"--state",
			state,
			"--limit",
			String(limit),
			"--json",
			"number,title,state,url,labels,updatedAt,body",
		],
		6_000,
	);

	if (!res.ok) {
		return {
			available: false,
			repo: resolved.repo,
			reason: res.stderr || "gh issue list failed",
			issues: [],
		};
	}

	try {
		const raw = JSON.parse(res.stdout) as Array<{
			number: number;
			title: string;
			state: string;
			url: string;
			labels?: Array<{ name?: string }>;
			updatedAt?: string;
			body?: string;
		}>;
		const issues: GithubIssueItem[] = raw.map((item) => ({
			number: item.number,
			title: item.title,
			state: item.state,
			url: item.url,
			labels: Array.isArray(item.labels)
				? item.labels.map((l) => l?.name ?? "").filter(Boolean)
				: [],
			updatedAt: item.updatedAt ?? "",
			body: item.body ?? "",
		}));
		return { available: true, repo: resolved.repo, issues };
	} catch {
		return {
			available: false,
			repo: resolved.repo,
			reason: "Failed to parse gh issue list JSON output",
			issues: [],
		};
	}
}

export function createGithubIssue(input: {
	repo?: string;
	path?: string;
	title: string;
	body?: string;
	labels?: string[];
}): { ok: boolean; repo?: string; url?: string; number?: number; error?: string } {
	const resolved = resolveGithubRepoSlug(input);
	if ("error" in resolved) {
		throw new BadRequestError(resolved.error);
	}
	const title = input.title?.trim();
	if (!title) {
		throw new BadRequestError("Issue title is required");
	}

	const args = [
		"issue",
		"create",
		"-R",
		resolved.repo,
		"--title",
		title,
		"--body",
		input.body ?? "",
	];
	if (Array.isArray(input.labels)) {
		for (const raw of input.labels) {
			const label = String(raw).trim();
			if (label) args.push("--label", label);
		}
	}

	const res = runGh(args, 8_000);
	if (!res.ok) {
		return { ok: false, repo: resolved.repo, error: res.stderr || "gh issue create failed" };
	}

	const url = res.stdout.split(/\r?\n/).pop()?.trim() || "";
	const numMatch = url.match(/\/issues\/(\d+)$/);
	const number = numMatch ? Number(numMatch[1]) : undefined;
	return { ok: true, repo: resolved.repo, url, number };
}

export function closeGithubIssue(input: {
	repo?: string;
	path?: string;
	number: number;
}): { ok: boolean; repo?: string; number: number; state?: string; error?: string } {
	const resolved = resolveGithubRepoSlug(input);
	if ("error" in resolved) {
		throw new BadRequestError(resolved.error);
	}
	if (!Number.isInteger(input.number) || input.number <= 0) {
		throw new BadRequestError("Valid positive issue number is required");
	}

	const res = runGh(["issue", "close", String(input.number), "-R", resolved.repo], 8_000);
	if (!res.ok) {
		return {
			ok: false,
			repo: resolved.repo,
			number: input.number,
			error: res.stderr || "gh issue close failed",
		};
	}

	return { ok: true, repo: resolved.repo, number: input.number, state: "closed" };
}

export function syncGithubIssuesToBoard(
	vaultPath: string,
	input: { repo?: string; path?: string; project?: string },
): { ok: boolean; repo?: string; synced: number; total: number; error?: string } {
	const listed = listGithubIssues({ repo: input.repo, path: input.path, state: "open", limit: 30 });
	if (!listed.available) {
		return {
			ok: false,
			repo: listed.repo,
			synced: 0,
			total: 0,
			error: listed.reason || "GitHub CLI unavailable",
		};
	}

	const repoName = listed.repo || input.repo || "";
	const projectSlug =
		input.project?.trim() || sanitizeSlug(repoName.split("/").pop() || repoName || "github");
	const existing = listTasks(vaultPath);
	let synced = 0;

	for (const issue of listed.issues) {
		const marker = `#${issue.number}`;
		const alreadyExists = existing.some(
			(t) => t.title.includes(marker) || t.notes.includes(issue.url),
		);
		if (alreadyExists) continue;

		createTask(vaultPath, {
			title: `${marker} ${issue.title}`,
			status: "todo",
			project: projectSlug,
			tags: Array.from(new Set(["github", projectSlug, ...issue.labels.slice(0, 3)])),
			priority: "medium",
			notes: `Synced from ${issue.url}`,
		});
		synced += 1;
	}

	return {
		ok: true,
		repo: repoName,
		synced,
		total: listed.issues.length,
	};
}

export interface GithubPrItem {
	number: number;
	title: string;
	state: string;
	url: string;
	headRefName: string;
	updatedAt: string;
}

export interface GithubRunItem {
	databaseId: number;
	name: string;
	status: string;
	conclusion: string;
	url: string;
	headBranch: string;
	updatedAt: string;
}

export interface GitWorktreeItem {
	path: string;
	head: string;
	branch: string;
}

export function listGithubPrs(input: {
	repo?: string;
	path?: string;
	limit?: number;
}): { available: boolean; reason?: string; repo?: string; items: GithubPrItem[] } {
	const resolved = resolveGithubRepoSlug(input);
	if ("error" in resolved) {
		return { available: false, reason: resolved.error, items: [] };
	}
	try {
		const proc = Bun.spawnSync(
			[
				"gh",
				"pr",
				"list",
				"--repo",
				resolved.repo,
				"--limit",
				String(input.limit ?? 10),
				"--json",
				"number,title,state,url,headRefName,updatedAt",
			],
			{ stdout: "pipe", stderr: "pipe" },
		);
		if (proc.exitCode !== 0) {
			return {
				available: false,
				repo: resolved.repo,
				reason: new TextDecoder().decode(proc.stderr).trim() || "gh pr list failed",
				items: [],
			};
		}
		const items = JSON.parse(new TextDecoder().decode(proc.stdout) || "[]") as GithubPrItem[];
		return { available: true, repo: resolved.repo, items };
	} catch (err) {
		return {
			available: false,
			repo: resolved.repo,
			reason: err instanceof Error ? err.message : "gh unavailable",
			items: [],
		};
	}
}

export function listGithubRuns(input: {
	repo?: string;
	path?: string;
	limit?: number;
}): { available: boolean; reason?: string; repo?: string; items: GithubRunItem[] } {
	const resolved = resolveGithubRepoSlug(input);
	if ("error" in resolved) {
		return { available: false, reason: resolved.error, items: [] };
	}
	try {
		const proc = Bun.spawnSync(
			[
				"gh",
				"run",
				"list",
				"--repo",
				resolved.repo,
				"--limit",
				String(input.limit ?? 8),
				"--json",
				"databaseId,name,status,conclusion,url,headBranch,updatedAt",
			],
			{ stdout: "pipe", stderr: "pipe" },
		);
		if (proc.exitCode !== 0) {
			return {
				available: false,
				repo: resolved.repo,
				reason: new TextDecoder().decode(proc.stderr).trim() || "gh run list failed",
				items: [],
			};
		}
		const items = JSON.parse(new TextDecoder().decode(proc.stdout) || "[]") as GithubRunItem[];
		return { available: true, repo: resolved.repo, items };
	} catch (err) {
		return {
			available: false,
			repo: resolved.repo,
			reason: err instanceof Error ? err.message : "gh unavailable",
			items: [],
		};
	}
}

export function parseWorktreePorcelain(raw: string): GitWorktreeItem[] {
	const blocks = raw
		.trim()
		.split(/\n\s*\n/)
		.filter(Boolean);
	const items: GitWorktreeItem[] = [];
	for (const block of blocks) {
		let path = "";
		let head = "";
		let branch = "";
		for (const line of block.split(/\r?\n/)) {
			if (line.startsWith("worktree ")) path = line.slice(9).trim();
			else if (line.startsWith("HEAD ")) head = line.slice(5).trim();
			else if (line.startsWith("branch ")) {
				branch = line.slice(7).trim().replace(/^refs\/heads\//, "");
			}
		}
		if (path) items.push({ path, head, branch: branch || "detached" });
	}
	return items;
}

export function listGitWorktrees(repoPath: string): GitWorktreeItem[] {
	if (!repoPath) return [];
	const abs = expandHome(repoPath);
	if (!existsSync(abs)) return [];
	try {
		const proc = Bun.spawnSync(["git", "-C", abs, "worktree", "list", "--porcelain"], {
			stdout: "pipe",
			stderr: "ignore",
		});
		if (proc.exitCode !== 0) return [];
		return parseWorktreePorcelain(new TextDecoder().decode(proc.stdout));
	} catch {
		return [];
	}
}

export function draftReleaseNotes(tag: string, commits: string[]): string {
	const features: string[] = [];
	const fixes: string[] = [];
	const other: string[] = [];
	for (const raw of commits) {
		const line = raw.trim();
		if (!line) continue;
		if (/^feat(?:\([^)]+\))?:/i.test(line)) features.push(`- ${line}`);
		else if (/^fix(?:\([^)]+\))?:/i.test(line)) fixes.push(`- ${line}`);
		else other.push(`- ${line}`);
	}
	const sections: string[] = [`# Release ${tag || "unreleased"}`, ""];
	if (features.length > 0) sections.push("## Features", ...features, "");
	if (fixes.length > 0) sections.push("## Fixes", ...fixes, "");
	if (other.length > 0) sections.push("## Other", ...other, "");
	if (features.length === 0 && fixes.length === 0 && other.length === 0) {
		sections.push("No commit entries provided.", "");
	}
	return sections.join("\n").trim();
}
