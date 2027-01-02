import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expandHome } from "./config.ts";
import type { ProjectRecord, RadarRepo } from "./types.ts";

export interface RadarCandidate {
	repo: RadarRepo;
	already_imported: boolean;
	duplicate_of?: string;
	ignored: boolean;
}

function ignoredFile(vaultPath: string): string {
	return join(vaultPath, ".taku", "radar-ignored.json");
}

function normalizeKey(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return "";
	if (trimmed === "~" || trimmed.startsWith("~/") || trimmed.startsWith("/")) {
		return resolve(expandHome(trimmed)).toLowerCase();
	}
	return trimmed.toLowerCase().replace(/\/+$/, "");
}

export function isProjectIgnored(
	ignored: Set<string>,
	project: { slug: string; repo_path?: string },
): boolean {
	if (ignored.size === 0) return false;
	const slugKey = normalizeKey(project.slug);
	const pathKey = project.repo_path?.trim() ? normalizeKey(project.repo_path) : "";
	if ((slugKey && ignored.has(slugKey)) || (pathKey && ignored.has(pathKey))) {
		return true;
	}
	for (const entry of ignored) {
		const norm = normalizeKey(entry);
		if (!norm) continue;
		if ((slugKey && norm === slugKey) || (pathKey && norm === pathKey)) {
			return true;
		}
	}
	return false;
}

export function loadIgnoredRepos(vaultPath: string): string[] {
	const file = ignoredFile(vaultPath);
	if (!existsSync(file)) return [];
	try {
		const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
		if (!Array.isArray(raw)) return [];
		return [...new Set(raw.map((item) => normalizeKey(String(item))).filter(Boolean))].sort();
	} catch {
		return [];
	}
}

function saveIgnoredRepos(vaultPath: string, slugs: string[]): string[] {
	const clean = [...new Set(slugs.map(normalizeKey).filter(Boolean))].sort();
	const dir = join(vaultPath, ".taku");
	mkdirSync(dir, { recursive: true });
	writeFileSync(ignoredFile(vaultPath), `${JSON.stringify(clean, null, 2)}\n`, "utf8");
	return clean;
}

export function addIgnoredRepos(vaultPath: string, slugs: string[]): string[] {
	const current = loadIgnoredRepos(vaultPath);
	return saveIgnoredRepos(vaultPath, [...current, ...slugs]);
}

export function removeIgnoredRepo(vaultPath: string, slug: string): string[] {
	const needle = normalizeKey(slug);
	const current = loadIgnoredRepos(vaultPath);
	return saveIgnoredRepos(
		vaultPath,
		current.filter((item) => item !== needle),
	);
}

export function annotateDiscoveredRepos(
	discovered: RadarRepo[],
	existing: ProjectRecord[],
	ignored: string[],
): RadarCandidate[] {
	const ignoredSet = new Set(ignored.map(normalizeKey));
	const existingBySlug = new Map(existing.map((p) => [normalizeKey(p.slug), p]));
	const existingByPath = new Map<string, ProjectRecord>();
	const existingByTitle = new Map<string, ProjectRecord>();

	for (const p of existing) {
		if (p.repo_path?.trim()) existingByPath.set(normalizeKey(p.repo_path), p);
		if (p.title?.trim()) existingByTitle.set(normalizeKey(p.title), p);
	}

	const seenPaths = new Map<string, string>();
	const seenTitles = new Map<string, string>();

	return discovered.map((repo) => {
		const slugKey = normalizeKey(repo.slug);
		const pathKey = normalizeKey(repo.repo_path || "");
		const titleKey = normalizeKey(repo.title || repo.slug);

		const exactExisting = existingBySlug.get(slugKey);
		const already_imported = Boolean(exactExisting);
		let duplicate_of: string | undefined;

		if (!already_imported) {
			const matchByPath = pathKey ? existingByPath.get(pathKey) : undefined;
			const matchByTitle = titleKey ? existingByTitle.get(titleKey) : undefined;
			if (matchByPath) duplicate_of = matchByPath.slug;
			else if (matchByTitle) duplicate_of = matchByTitle.slug;
			else if (pathKey && seenPaths.has(pathKey)) duplicate_of = seenPaths.get(pathKey);
			else if (titleKey && seenTitles.has(titleKey)) duplicate_of = seenTitles.get(titleKey);
		}

		if (pathKey && !seenPaths.has(pathKey)) seenPaths.set(pathKey, repo.slug);
		if (titleKey && !seenTitles.has(titleKey)) seenTitles.set(titleKey, repo.slug);

		const ignoredFlag = isProjectIgnored(ignoredSet, repo);
		return {
			repo,
			already_imported,
			...(duplicate_of ? { duplicate_of } : {}),
			ignored: ignoredFlag,
		};
	});
}
