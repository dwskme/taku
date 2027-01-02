import type { Database } from "bun:sqlite";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseToml } from "smol-toml";
import { expandHome } from "./config.ts";
import { deleteRecordByPath, upsertRecord } from "./db.ts";
import type { ProjectRecord, RadarRepo } from "./types.ts";
import {
	deleteProject,
	listProjects,
	projectToVaultRecord,
	sanitizeSlug,
	writeProject,
} from "./vault.ts";

const DEFAULT_IGNORED = new Set(["node_modules", "target", "dist", "build", "vendor"]);

function isIgnoredDir(name: string, extraIgnored?: Set<string>): boolean {
	if (!name || name.startsWith(".")) return true;
	return DEFAULT_IGNORED.has(name) || Boolean(extraIgnored?.has(name));
}

function cleanMarkdownSummaryLine(raw: string): string {
	return raw
		.replace(/<[^>]+>/g, " ")
		.replace(/^>+\s*/, "")
		.replace(/!\[[^\]]*\]\([^)]+\)/g, "")
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
		.replace(/[*_`]+/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

function isHtmlOrBadgeLine(line: string): boolean {
	if (!line) return true;
	if (
		line.startsWith("![") ||
		line.startsWith("[![") ||
		line.startsWith("```") ||
		line.startsWith("---") ||
		line.startsWith("|")
	) {
		return true;
	}
	if (/^<\/?(?:p|div|img|a|br|hr|table|tr|td|th|center|picture|source|span|h[1-6])\b/i.test(line)) {
		return true;
	}
	return false;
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
	const lines = raw.split(/\r?\n/).slice(0, 60);
	let mdTitle = "";
	let summary = "";
	let openHeadingLevel: string | null = null;
	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line) continue;
		if (openHeadingLevel) {
			if (new RegExp(`</h${openHeadingLevel}>`, "i").test(line)) {
				openHeadingLevel = null;
			}
			continue;
		}
		if (line.startsWith("#")) {
			if (!mdTitle) {
				const h1Match = line.match(/^#\s+(.+)$/);
				if (h1Match) {
					const cleanedTitle = cleanMarkdownSummaryLine(h1Match[1]);
					if (cleanedTitle) mdTitle = cleanedTitle;
				}
			}
			continue;
		}
		const openHeadingMatch = line.match(/<h([1-6])(?:\s|>|$)/i);
		if (openHeadingMatch && !new RegExp(`</h${openHeadingMatch[1]}>`, "i").test(line)) {
			openHeadingLevel = openHeadingMatch[1];
			continue;
		}
		if (isHtmlOrBadgeLine(line)) continue;
		const cleaned = cleanMarkdownSummaryLine(line);
		if (!cleaned || cleaned.length < 8) continue;
		if (!summary) summary = cleaned;
		if (mdTitle && summary) break;
	}

	let title = mdTitle;
	if (!title) {
		const htmlMatch = lines.join("\n").match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
		if (htmlMatch) {
			const htmlTitle = cleanMarkdownSummaryLine(htmlMatch[1]);
			if (htmlTitle) title = htmlTitle;
		}
	}
	return [title, summary];
}

function readManifestName(repoDir: string): string {
	const pkgPath = join(repoDir, "package.json");
	if (existsSync(pkgPath)) {
		try {
			const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { name?: unknown };
			if (typeof pkg.name === "string" && pkg.name.trim()) {
				return pkg.name.trim();
			}
		} catch {}
	}

	const cargoPath = join(repoDir, "Cargo.toml");
	if (existsSync(cargoPath)) {
		try {
			const parsed = parseToml(readFileSync(cargoPath, "utf8")) as {
				package?: { name?: unknown };
			};
			if (typeof parsed.package?.name === "string" && parsed.package.name.trim()) {
				return parsed.package.name.trim();
			}
		} catch {}
	}

	const pyprojectPath = join(repoDir, "pyproject.toml");
	if (existsSync(pyprojectPath)) {
		try {
			const parsed = parseToml(readFileSync(pyprojectPath, "utf8")) as {
				project?: { name?: unknown };
			};
			if (typeof parsed.project?.name === "string" && parsed.project.name.trim()) {
				return parsed.project.name.trim();
			}
		} catch {}
	}

	return "";
}

function detectTech(repoDir: string): string[] {
	const tech = new Set<string>();
	const pkgPath = join(repoDir, "package.json");
	if (existsSync(join(repoDir, "bun.lock")) || existsSync(join(repoDir, "bun.lockb"))) {
		tech.add("bun");
	}
	if (existsSync(pkgPath)) {
		try {
			const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
				dependencies?: Record<string, string>;
				devDependencies?: Record<string, string>;
				scripts?: Record<string, string>;
			};
			const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
			const depNames = Object.keys(deps).map((k) => k.toLowerCase());
			const scriptText = Object.values(pkg.scripts ?? {}).join(" ").toLowerCase();
			if (scriptText.includes("bun ")) tech.add("bun");
			if (depNames.some((d) => d === "svelte" || d.startsWith("@sveltejs/"))) tech.add("svelte");
			if (depNames.some((d) => d === "wxt")) tech.add("wxt");
			if (depNames.some((d) => d === "tailwindcss" || d.includes("tailwind"))) tech.add("tailwind");
			if (depNames.some((d) => d === "typescript" || d === "@types/bun")) tech.add("typescript");
			if (depNames.some((d) => d === "hono")) tech.add("hono");
			if (depNames.some((d) => d === "react" || d === "next")) tech.add("react");
			if (depNames.some((d) => d === "astro")) tech.add("astro");
			if (depNames.some((d) => d.includes("modelcontextprotocol"))) tech.add("mcp");
			if (depNames.some((d) => d.includes("sqlite"))) tech.add("sqlite");
			if (tech.size === 0) tech.add("node");
		} catch {
			tech.add("node");
		}
	}
	const cargoPath = join(repoDir, "Cargo.toml");
	if (existsSync(cargoPath)) {
		tech.add("rust");
		try {
			const cargoRaw = readFileSync(cargoPath, "utf8").toLowerCase();
			if (cargoRaw.includes("sqlite") || cargoRaw.includes("rusqlite")) tech.add("sqlite");
		} catch {}
	}
	if (existsSync(join(repoDir, "package.blood"))) tech.add("blood");
	if (existsSync(join(repoDir, "pyproject.toml"))) tech.add("python");
	if (existsSync(join(repoDir, "go.mod"))) tech.add("go");
	if (existsSync(join(repoDir, "Package.swift"))) tech.add("swift");
	return Array.from(tech);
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
	const title = readmeTitle || readManifestName(repoDir) || folderName;
	const recentCommits = hasGit
		? runGitLines(["-C", repoDir, "log", "-n", "5", "--oneline"])
		: [];
	const latestTag = hasGit
		? (runGitLines(["-C", repoDir, "describe", "--tags", "--abbrev=0"])[0] ?? "")
		: "";
	return {
		slug: sanitizeSlug(folderName),
		title,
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
		source: "scan",
	};
}

function normalizePathKey(raw: string): string {
	const trimmed = raw.trim();
	return trimmed ? resolve(expandHome(trimmed)).toLowerCase() : "";
}

export function upsertScannedProject(
	vaultPath: string,
	db: Database,
	repo: RadarRepo,
): ProjectRecord {
	const existingProjects = listProjects(vaultPath);
	const repoPathKey = normalizePathKey(repo.repo_path);
	const repoSlugKey = repo.slug.trim().toLowerCase();

	let existing = repoPathKey
		? existingProjects.find((p) => normalizePathKey(p.repo_path) === repoPathKey)
		: undefined;

	if (!existing) {
		existing = existingProjects.find(
			(p) => !p.repo_path?.trim() && p.slug.toLowerCase() === repoSlugKey,
		);
	}

	const scanned = radarRepoToProject(repo);
	let next: ProjectRecord;

	if (existing?.source === "manual") {
		next = {
			...existing,
			summary: existing.summary.trim() ? existing.summary : scanned.summary,
			tech: existing.tech.length === 0 ? scanned.tech : existing.tech,
			latest_tag: scanned.latest_tag || existing.latest_tag,
			body: existing.body.trim() ? existing.body : scanned.body,
			source: "manual",
		};
	} else if (existing) {
		next = {
			...scanned,
			slug: existing.slug,
			pinned: existing.pinned,
			status: existing.status === "archived" ? "archived" : "active",
			repo_url: existing.repo_url,
			demo_url: existing.demo_url,
			tags: existing.tags,
			links: existing.links,
			source: "scan",
		};
	} else {
		const usedSlugs = new Set(existingProjects.map((p) => p.slug.toLowerCase()));
		let candidateSlug = scanned.slug;
		if (usedSlugs.has(candidateSlug.toLowerCase())) {
			let n = 2;
			while (usedSlugs.has(`${scanned.slug}-${n}`.toLowerCase())) {
				n += 1;
			}
			candidateSlug = `${scanned.slug}-${n}`;
		}
		next = {
			...scanned,
			slug: candidateSlug,
			source: "scan",
		};
	}

	writeProject(vaultPath, next);
	upsertRecord(db, projectToVaultRecord(next));
	return next;
}

export function pruneStaleScannedProjects(
	vaultPath: string,
	db: Database,
	devRoots: string[],
): string[] {
	const normalizedRoots = devRoots
		.map((r) => r.trim())
		.filter(Boolean)
		.map((r) => resolve(expandHome(r)));
	const pruned: string[] = [];

	for (const p of listProjects(vaultPath)) {
		if (p.source !== "scan") continue;
		const rawPath = p.repo_path?.trim() ?? "";
		const expanded = rawPath ? expandHome(rawPath) : "";
		const resolved = expanded ? resolve(expanded) : "";
		const missing = !expanded || !existsSync(expanded);
		const inRoots =
			Boolean(resolved) &&
			normalizedRoots.some(
				(root) => resolved === root || (root === "/" ? true : resolved.startsWith(`${root}/`)),
			);

		if (missing || !inRoots) {
			try {
				const relPath = deleteProject(vaultPath, p.slug);
				deleteRecordByPath(db, relPath);
				pruned.push(p.slug);
			} catch {
				// Skip if already missing.
			}
		}
	}

	return pruned;
}
