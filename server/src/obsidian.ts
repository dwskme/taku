import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import matter from "gray-matter";
import { BadRequestError } from "./vault.ts";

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

export function extractWikilinks(markdown: string): string[] {
	const found = new Set<string>();
	const regex = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
	for (const match of markdown.matchAll(regex)) {
		const target = match[1]?.trim();
		if (target) found.add(target);
	}
	return [...found];
}

function collectMarkdownFiles(rootDir: string, baseRel: string): Array<{ abs: string; rel: string }> {
	if (!existsSync(rootDir)) return [];
	const out: Array<{ abs: string; rel: string }> = [];
	const walk = (dir: string, relPrefix: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (entry.name.startsWith(".")) continue;
			const abs = join(dir, entry.name);
			const rel = `${relPrefix}/${entry.name}`;
			if (entry.isDirectory()) {
				walk(abs, rel);
			} else if (entry.name.endsWith(".md") || entry.name.endsWith(".mdx")) {
				out.push({ abs, rel });
			}
		}
	};
	walk(rootDir, baseRel);
	return out;
}

export function findBacklinks(vaultPath: string, targetSlug: string): ObsidianBacklink[] {
	const needle = targetSlug.trim().toLowerCase();
	if (!needle) return [];

	const files = [
		...collectMarkdownFiles(join(vaultPath, "content"), "content").map((f) => ({
			...f,
			kind: "content" as const,
		})),
		...collectMarkdownFiles(join(vaultPath, "library"), "library").map((f) => ({
			...f,
			kind: "library" as const,
		})),
	];

	const results: ObsidianBacklink[] = [];
	for (const file of files) {
		try {
			const raw = readFileSync(file.abs, "utf8");
			const links = extractWikilinks(raw).map((l) => l.toLowerCase());
			if (!links.includes(needle)) continue;
			const parsed = matter(raw);
			const title =
				typeof parsed.data.title === "string" && parsed.data.title.trim()
					? parsed.data.title.trim()
					: file.rel;
			results.push({ path: file.rel, title, kind: file.kind });
		} catch {
			// skip unreadable files
		}
	}
	return results;
}

export function checkFileConflict(
	vaultPath: string,
	relPath: string,
	clientUpdatedMs: number,
): ConflictCheckResult {
	const cleanRel = relPath.trim();
	if (!cleanRel || cleanRel.includes("..") || cleanRel.startsWith("/")) {
		throw new BadRequestError("Invalid vault path");
	}
	const root = resolve(vaultPath);
	const abs = resolve(root, cleanRel);
	if (abs !== root && !abs.startsWith(`${root}${sep}`)) {
		throw new BadRequestError("Path escapes vault root");
	}
	if (!existsSync(abs)) {
		return { conflict: false, disk_mtime_ms: 0 };
	}
	const mtimeMs = Math.floor(statSync(abs).mtimeMs);
	const conflict = clientUpdatedMs > 0 && mtimeMs > clientUpdatedMs + 1000;
	if (!conflict) {
		return { conflict: false, disk_mtime_ms: mtimeMs };
	}
	const raw = readFileSync(abs, "utf8");
	return {
		conflict: true,
		disk_mtime_ms: mtimeMs,
		disk_preview: raw.slice(0, 400),
	};
}
