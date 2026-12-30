import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ProjectRecord, RadarRepo } from "./types.ts";
import { sanitizeSlug } from "./vault.ts";

const DEFAULT_IGNORED = new Set(["node_modules", "target", "dist", "build", "vendor"]);

function isIgnoredDir(name: string, extraIgnored?: Set<string>): boolean {
	if (!name || name.startsWith(".")) return true;
	return DEFAULT_IGNORED.has(name) || Boolean(extraIgnored?.has(name));
}

function readReadmeHead(repoDir: string): [string, string] {
	const upper = join(repoDir, "README.md");
	const lower = join(repoDir, "readme.md");
	const target = existsSync(upper) ? upper : existsSync(lower) ? lower : "";
	if (!target) return ["", ""];
	let raw = "";
	try {
		raw = readFileSync(target, "utf8");
	} catch {
		return ["", ""];
	}
	const lines = raw.split(/\r?\n/).slice(0, 20);
	let title = "";
	let summary = "";
	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line) continue;
		if (line.startsWith("#")) {
			if (!title) {
				title = line.replace(/^#+\s*/, "").trim();
			}
			continue;
		}
		if (
			line.startsWith("![") ||
			line.startsWith("[![") ||
			line.startsWith("```") ||
			line.startsWith("---")
		) {
			continue;
		}
		if (!summary) summary = line;
		if (title && summary) break;
	}
	return [title, summary];
}

function detectTech(repoDir: string): string[] {
	const tech: string[] = [];
	if (existsSync(join(repoDir, "package.json"))) tech.push("node");
	if (existsSync(join(repoDir, "Cargo.toml"))) tech.push("rust");
	if (existsSync(join(repoDir, "package.blood"))) tech.push("blood");
	if (existsSync(join(repoDir, "pyproject.toml"))) tech.push("python");
	if (existsSync(join(repoDir, "go.mod"))) tech.push("go");
	return tech;
}

function runGitLines(args: string[]): string[] {
	try {
		const proc = Bun.spawnSync(["git", ...args], {
			stdout: "pipe",
			stderr: "pipe",
			timeout: 3_000,
		});
		if (proc.exitCode !== 0) return [];
		return new TextDecoder()
			.decode(proc.stdout)
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);
	} catch {
		return [];
	}
}

export function scanRepoDir(repoDir: string, folderName: string): RadarRepo | null {
	const hasGit = existsSync(join(repoDir, ".git"));
	const tech = detectTech(repoDir);
	const [readmeTitle, summary] = readReadmeHead(repoDir);
	if (!hasGit && tech.length === 0 && !readmeTitle && !summary) {
		return null;
	}
	const recentCommits = hasGit
		? runGitLines(["-C", repoDir, "log", "-n", "5", "--oneline"])
		: [];
	const latestTag = hasGit
		? (runGitLines(["-C", repoDir, "describe", "--tags", "--abbrev=0"])[0] ?? "")
		: "";
	return {
		slug: sanitizeSlug(folderName),
		title: readmeTitle || folderName,
		summary,
		repo_path: repoDir,
		tech,
		latest_tag: latestTag,
		recent_commits: recentCommits,
	};
}

export function scanDevRoots(devRoots: string[], ignoreDirs: string[] = []): RadarRepo[] {
	const extraIgnored = new Set(ignoreDirs);
	const repos: RadarRepo[] = [];
	for (const root of devRoots) {
		if (!root || !existsSync(root)) continue;
		try {
			for (const entry of readdirSync(root, { withFileTypes: true })) {
				if (!entry.isDirectory() || isIgnoredDir(entry.name, extraIgnored)) continue;
				const repoDir = join(root, entry.name);
				const scanned = scanRepoDir(repoDir, entry.name);
				if (scanned) repos.push(scanned);
			}
		} catch {
			// Skip unreadable root.
		}
	}
	return repos;
}

export function radarRepoToProject(r: RadarRepo): ProjectRecord {
	let body = "";
	if (r.summary) {
		body += `${r.summary}\n`;
	}
	if (r.recent_commits.length > 0) {
		if (body) body += "\n";
		body += "## Recent Commits\n";
		for (const c of r.recent_commits) {
			body += `- ${c}\n`;
		}
	}
	return {
		slug: r.slug,
		title: r.title,
		status: "active",
		updated: "",
		summary: r.summary,
		repo_path: r.repo_path,
		repo_url: "",
		tech: r.tech,
		latest_tag: r.latest_tag,
		body,
	};
}
