import type { Database } from "bun:sqlite";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import chokidar, { type FSWatcher } from "chokidar";
import matter from "gray-matter";
import { deleteRecordByPath, upsertRecord } from "./db.ts";
import { emitEvent } from "./events.ts";
import type {
	ContentRecord,
	ContentUpsert,
	LibraryNote,
	ProjectRecord,
	VaultRecord,
} from "./types.ts";

const VALID_PLATFORMS = new Set(["linkedin", "x", "reddit", "blog"]);

export class BadRequestError extends Error {
	status = 400;
}

export class NotFoundError extends Error {
	status = 404;
}

export function isTemplateFilename(name: string): boolean {
	return name.startsWith("_");
}

export function validateSlug(slug: string): void {
	if (!slug || !/^[A-Za-z0-9_-]+$/.test(slug)) {
		throw new BadRequestError(`Invalid slug: ${slug}`);
	}
}

export function validatePlatform(platform: string): void {
	if (!platform || !/^[A-Za-z0-9_-]+$/.test(platform)) {
		throw new BadRequestError(`Invalid platform: ${platform}`);
	}
}

export function sanitizeSlug(name: string): string {
	const cleaned = name
		.toLowerCase()
		.replace(/[^a-z0-9_]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return cleaned || "repo";
}

export function validateRelVaultPath(vaultPath: string, relPath: string): string {
	const clean = relPath.trim().replace(/^\/+/, "");
	if (!clean || clean.includes("..") || clean.includes("\0")) {
		throw new BadRequestError(`Invalid vault path: ${relPath}`);
	}
	const root = resolve(vaultPath);
	const abs = resolve(root, clean);
	if (abs !== root && !abs.startsWith(`${root}/`)) {
		throw new BadRequestError(`Path escapes vault root: ${relPath}`);
	}
	return abs;
}

function yamlEscape(v: string): string {
	return v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}

function pushYaml(lines: string[], key: string, val: string): void {
	if (val) {
		lines.push(`${key}: "${yamlEscape(val)}"`);
	}
}

function toStr(val: unknown, fallback = ""): string {
	if (typeof val === "string") return val;
	if (val instanceof Date) return val.toISOString().slice(0, 10);
	if (typeof val === "number" || typeof val === "boolean") return String(val);
	return fallback;
}

function parseTechList(val: unknown): string[] {
	if (Array.isArray(val)) {
		return val.map((v) => String(v).trim()).filter(Boolean);
	}
	if (typeof val === "string") {
		let trimmed = val.trim();
		if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
			trimmed = trimmed.slice(1, -1).trim();
		}
		if (!trimmed) return [];
		return trimmed
			.split(",")
			.map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
			.filter(Boolean);
	}
	return [];
}

export function ensureVaultDirs(vaultPath: string): void {
	const dirs = [
		"content/linkedin",
		"content/x",
		"content/reddit",
		"content/blog",
		"projects",
		"daily",
		"library",
		"decisions",
		"media",
		"boards",
		"templates",
		"snippets",
		"plugins",
		".taku",
	];
	for (const d of dirs) {
		const target = join(vaultPath, d);
		if (existsSync(target)) continue;
		try {
			lstatSync(target);
			continue;
		} catch {
			// Not a dangling symlink; create directory.
		}
		try {
			mkdirSync(target, { recursive: true });
		} catch (err) {
			if ((err as NodeJS.ErrnoException)?.code !== "EEXIST") {
				throw err;
			}
		}
	}
}

export function renderProjectMarkdown(p: ProjectRecord): string {
	const data: Record<string, unknown> = {
		title: p.title,
		status: p.status,
		updated: p.updated,
	};
	if (p.summary) data.summary = p.summary;
	if (p.repo_path) data.repo_path = p.repo_path;
	if (p.repo_url) data.repo_url = p.repo_url;
	if (p.demo_url) data.demo_url = p.demo_url;
	if (p.tech.length > 0) data.tech = p.tech.join(", ");
	if (p.latest_tag) data.latest_tag = p.latest_tag;
	if (p.pinned) data.pinned = true;
	if (p.tags && p.tags.length > 0) data.tags = p.tags;
	if (p.links && p.links.length > 0) data.links = p.links;
	if (p.source) data.source = p.source;
	return matter.stringify(p.body ? `${p.body.trim()}\n` : "", data);
}

export function projectFromMarkdown(slug: string, raw: string): ProjectRecord {
	const parsed = matter(raw);
	const fm = parsed.data as Record<string, unknown>;
	const rawLinks = Array.isArray(fm.links) ? fm.links : [];
	const links = rawLinks
		.filter((l): l is Record<string, unknown> => Boolean(l && typeof l === "object" && typeof (l as Record<string, unknown>).url === "string"))
		.map((l) => ({
			label: String(l.label || l.url),
			url: String(l.url),
			...(typeof l.kind === "string" && l.kind ? { kind: l.kind } : {}),
		}));
	return {
		slug,
		title: toStr(fm.title, slug),
		status: toStr(fm.status, "active"),
		updated: toStr(fm.updated, ""),
		summary: toStr(fm.summary, ""),
		repo_path: toStr(fm.repo_path, ""),
		repo_url: toStr(fm.repo_url, ""),
		demo_url: toStr(fm.demo_url, ""),
		tech: parseTechList(fm.tech),
		latest_tag: toStr(fm.latest_tag, ""),
		body: parsed.content.trim(),
		pinned: fm.pinned === true || fm.pinned === "true",
		tags: parseTechList(fm.tags),
		links,
		source: fm.source === "manual" || fm.source === "scan" ? fm.source : undefined,
	};
}

export function projectToVaultRecord(p: ProjectRecord): VaultRecord {
	return {
		id: `project:${p.slug}`,
		kind: "project",
		path: `projects/${p.slug}.md`,
		title: p.title,
		platform: "",
		status: p.status,
		frontmatter_json: JSON.stringify(p),
		body: p.body,
		updated_at: p.updated,
	};
}

export function writeProject(vaultPath: string, p: ProjectRecord): string {
	validateSlug(p.slug);
	const dir = join(vaultPath, "projects");
	mkdirSync(dir, { recursive: true });
	const filePath = join(dir, `${p.slug}.md`);
	writeFileSync(filePath, renderProjectMarkdown(p), "utf8");
	return `projects/${p.slug}.md`;
}

export function listProjects(vaultPath: string): ProjectRecord[] {
	const dir = join(vaultPath, "projects");
	if (!existsSync(dir)) return [];
	const out: ProjectRecord[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isFile() || !entry.name.endsWith(".md") || entry.name.length <= 3 || isTemplateFilename(entry.name)) continue;
		const slug = entry.name.slice(0, -3);
		try {
			const raw = readFileSync(join(dir, entry.name), "utf8");
			out.push(projectFromMarkdown(slug, raw));
		} catch {
			// Skip unreadable files.
		}
	}
	return out;
}

export function getProject(vaultPath: string, slug: string): ProjectRecord | null {
	validateSlug(slug);
	const filePath = join(vaultPath, "projects", `${slug}.md`);
	if (!existsSync(filePath)) return null;
	const raw = readFileSync(filePath, "utf8");
	return projectFromMarkdown(slug, raw);
}

export function deleteProject(vaultPath: string, slug: string): string {
	validateSlug(slug);
	const relPath = `projects/${slug}.md`;
	const filePath = join(vaultPath, relPath);
	if (!existsSync(filePath)) {
		throw new NotFoundError(`Project not found: ${slug}`);
	}
	rmSync(filePath);
	return relPath;
}

export function renderContentMarkdown(c: ContentRecord): string {
	const lines = ["---"];
	lines.push(`title: "${yamlEscape(c.title)}"`);
	lines.push(`platform: "${yamlEscape(c.platform)}"`);
	lines.push(`status: "${yamlEscape(c.status)}"`);
	pushYaml(lines, "created", c.created);
	pushYaml(lines, "updated", c.updated);
	pushYaml(lines, "project", c.project);
	lines.push("---");
	let out = `${lines.join("\n")}\n`;
	if (c.body) {
		out += `\n${c.body}`;
		if (!c.body.endsWith("\n")) out += "\n";
	}
	return out;
}

export function contentFromMarkdown(platformDir: string, slug: string, raw: string): ContentRecord {
	const parsed = matter(raw);
	const fm = parsed.data as Record<string, unknown>;
	const platform = toStr(fm.platform, platformDir);
	return {
		id: `${platform}--${slug}`,
		slug,
		title: toStr(fm.title, slug),
		platform,
		status: toStr(fm.status, "draft"),
		created: toStr(fm.created, ""),
		updated: toStr(fm.updated, ""),
		project: toStr(fm.project, ""),
		body: parsed.content.trim(),
		path: `content/${platform}/${slug}.md`,
	};
}

export function contentToVaultRecord(c: ContentRecord): VaultRecord {
	return {
		id: `content:${c.path}`,
		kind: "content",
		path: c.path,
		title: c.title,
		platform: c.platform,
		status: c.status,
		frontmatter_json: JSON.stringify(c),
		body: c.body,
		updated_at: c.updated || c.created,
	};
}

export function buildContentRecord(slugOverride: string, draft: ContentUpsert): ContentRecord {
	validatePlatform(draft.platform);
	const rawSlug = slugOverride || draft.slug || sanitizeSlug(draft.title);
	const slug = rawSlug.includes("--") ? rawSlug.slice(rawSlug.indexOf("--") + 2) : rawSlug;
	validateSlug(slug);
	const status = draft.status?.trim() || "draft";
	const today = new Date().toISOString().slice(0, 10);
	return {
		id: `${draft.platform}--${slug}`,
		slug,
		title: draft.title,
		platform: draft.platform,
		status,
		created: draft.created?.trim() || today,
		updated: draft.updated?.trim() || today,
		project: draft.project ?? "",
		body: draft.body ?? "",
		path: `content/${draft.platform}/${slug}.md`,
	};
}

export function writeContent(vaultPath: string, c: ContentRecord): string {
	validatePlatform(c.platform);
	validateSlug(c.slug);
	const dir = join(vaultPath, "content", c.platform);
	mkdirSync(dir, { recursive: true });
	const filePath = join(dir, `${c.slug}.md`);
	writeFileSync(filePath, renderContentMarkdown(c), "utf8");
	return `content/${c.platform}/${c.slug}.md`;
}

export function listContent(
	vaultPath: string,
	platformFilter = "",
	statusFilter = "",
): ContentRecord[] {
	const out: ContentRecord[] = [];
	const contentRoot = join(vaultPath, "content");
	if (!existsSync(contentRoot)) return out;
	const platformDirs = readdirSync(contentRoot, { withFileTypes: true })
		.filter((d) => d.isDirectory() && !d.name.startsWith("."))
		.map((d) => d.name);

	for (const platform of platformDirs) {
		if (platformFilter && platform !== platformFilter) continue;
		const dir = join(contentRoot, platform);
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (
				!entry.isFile() ||
				!entry.name.endsWith(".md") ||
				entry.name.length <= 3 ||
				isTemplateFilename(entry.name)
			) {
				continue;
			}
			const slug = entry.name.slice(0, -3);
			try {
				const raw = readFileSync(join(dir, entry.name), "utf8");
				const rec = contentFromMarkdown(platform, slug, raw);
				if (statusFilter && rec.status !== statusFilter) continue;
				out.push(rec);
			} catch {
				// Skip unreadable files.
			}
		}
	}
	return out;
}

export function findContentById(vaultPath: string, id: string): ContentRecord | null {
	const all = listContent(vaultPath);
	return all.find((item) => item.id === id || item.slug === id) ?? null;
}

export function deleteContent(vaultPath: string, id: string): ContentRecord {
	const found = findContentById(vaultPath, id);
	if (!found) {
		throw new NotFoundError(`Content not found: ${id}`);
	}
	const absPath = validateRelVaultPath(vaultPath, found.path);
	if (existsSync(absPath)) {
		rmSync(absPath);
	}
	return found;
}

export function readVaultFile(
	vaultPath: string,
	relPath: string,
): { path: string; content: string; frontmatter: Record<string, unknown>; body: string } {
	const absPath = validateRelVaultPath(vaultPath, relPath);
	if (!existsSync(absPath) || !statSync(absPath).isFile()) {
		throw new NotFoundError(`Vault file not found: ${relPath}`);
	}
	const content = readFileSync(absPath, "utf8");
	const parsed = matter(content);
	return {
		path: relPath.replace(/^\/+/, ""),
		content,
		frontmatter: (parsed.data ?? {}) as Record<string, unknown>,
		body: parsed.content.trim(),
	};
}

export function writeVaultFile(vaultPath: string, relPath: string, content: string): string {
	const absPath = validateRelVaultPath(vaultPath, relPath);
	mkdirSync(dirname(absPath), { recursive: true });
	writeFileSync(absPath, content, "utf8");
	return relPath.replace(/^\/+/, "");
}

export function deleteVaultFile(vaultPath: string, relPath: string): string {
	const absPath = validateRelVaultPath(vaultPath, relPath);
	if (!existsSync(absPath)) {
		throw new NotFoundError(`Vault file not found: ${relPath}`);
	}
	rmSync(absPath);
	return relPath.replace(/^\/+/, "");
}

export function renderLibraryNoteMarkdown(note: LibraryNote): string {
	const lines = ["---"];
	lines.push(`title: "${yamlEscape(note.title)}"`);
	lines.push(`status: "${yamlEscape(note.status)}"`);
	if (note.updated) lines.push(`updated: "${yamlEscape(note.updated)}"`);
	if (note.tags.length > 0) {
		lines.push(`tags: "${yamlEscape(note.tags.join(", "))}"`);
	}
	lines.push("---");
	let out = `${lines.join("\n")}\n`;
	if (note.body) {
		out += `\n${note.body}`;
		if (!note.body.endsWith("\n")) out += "\n";
	}
	return out;
}

export function libraryNoteFromMarkdown(slug: string, raw: string): LibraryNote {
	const parsed = matter(raw);
	const fm = parsed.data as Record<string, unknown>;
	return {
		slug,
		title: toStr(fm.title, slug),
		tags: parseTechList(fm.tags),
		status: toStr(fm.status, "active"),
		updated: toStr(fm.updated, toStr(fm.date, toStr(fm.created, ""))),
		body: parsed.content.trim(),
		path: `library/${slug}.md`,
	};
}

export function libraryNoteToVaultRecord(note: LibraryNote): VaultRecord {
	return {
		id: `note:${note.path}`,
		kind: "note",
		path: note.path,
		title: note.title,
		platform: "",
		status: note.status,
		frontmatter_json: JSON.stringify(note),
		body: note.body,
		updated_at: note.updated,
	};
}

export function listLibraryNotes(vaultPath: string): LibraryNote[] {
	const dir = join(vaultPath, "library");
	if (!existsSync(dir)) return [];
	const out: LibraryNote[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isFile() || !entry.name.endsWith(".md") || entry.name.length <= 3 || isTemplateFilename(entry.name)) continue;
		const slug = entry.name.slice(0, -3);
		try {
			const raw = readFileSync(join(dir, entry.name), "utf8");
			out.push(libraryNoteFromMarkdown(slug, raw));
		} catch {
			// Skip unreadable library files.
		}
	}
	return out.sort((a, b) => (b.updated || "").localeCompare(a.updated || "") || a.slug.localeCompare(b.slug));
}

export function getLibraryNote(vaultPath: string, slug: string): LibraryNote | null {
	validateSlug(slug);
	const filePath = join(vaultPath, "library", `${slug}.md`);
	if (!existsSync(filePath)) return null;
	const raw = readFileSync(filePath, "utf8");
	return libraryNoteFromMarkdown(slug, raw);
}

export function writeLibraryNote(vaultPath: string, note: LibraryNote): string {
	validateSlug(note.slug);
	const dir = join(vaultPath, "library");
	mkdirSync(dir, { recursive: true });
	const filePath = join(dir, `${note.slug}.md`);
	writeFileSync(filePath, renderLibraryNoteMarkdown(note), "utf8");
	return `library/${note.slug}.md`;
}

export function deleteLibraryNote(vaultPath: string, slug: string): string {
	validateSlug(slug);
	const relPath = `library/${slug}.md`;
	const filePath = join(vaultPath, relPath);
	if (!existsSync(filePath)) {
		throw new NotFoundError(`Library note not found: ${slug}`);
	}
	rmSync(filePath);
	return relPath;
}

function collectMarkdownDir(
	vaultPath: string,
	relDir: string,
	kind: string,
	platformHint: string,
	out: VaultRecord[],
): void {
	const absDir = join(vaultPath, relDir);
	if (!existsSync(absDir)) return;
	for (const entry of readdirSync(absDir, { withFileTypes: true })) {
		if (entry.name.startsWith(".")) continue;
		const childRel = `${relDir}/${entry.name}`;
		if (entry.isDirectory()) {
			const nextPlatform = platformHint || entry.name;
			collectMarkdownDir(vaultPath, childRel, kind, nextPlatform, out);
		} else if (
			entry.isFile() &&
			entry.name.endsWith(".md") &&
			entry.name.length > 3 &&
			!isTemplateFilename(entry.name)
		) {
			const slug = entry.name.slice(0, -3);
			try {
				const raw = readFileSync(join(vaultPath, childRel), "utf8");
				const parsed = matter(raw);
				const fm = parsed.data as Record<string, unknown>;
				const platform = kind === "content" ? toStr(fm.platform, platformHint) : "";
				const title = toStr(fm.title, slug);
				const status = toStr(fm.status, kind === "decision" ? "accepted" : "draft");
				const updated = toStr(fm.updated, toStr(fm.date, toStr(fm.created, "")));
				out.push({
					id: kind === "decision" ? `decision:${slug}` : `${kind}:${childRel}`,
					kind,
					path: childRel,
					title,
					platform,
					status,
					frontmatter_json: JSON.stringify(fm),
					body: parsed.content.trim(),
					updated_at: updated,
				});
			} catch {
				// Skip unreadable files.
			}
		}
	}
}

export function scanVaultRecords(vaultPath: string): VaultRecord[] {
	const out: VaultRecord[] = [];
	for (const p of listProjects(vaultPath)) {
		out.push(projectToVaultRecord(p));
	}
	collectMarkdownDir(vaultPath, "content", "content", "", out);
	collectMarkdownDir(vaultPath, "decisions", "decision", "", out);
	collectMarkdownDir(vaultPath, "library", "note", "", out);
	return out;
}

export function reindexVault(db: Database, vaultPath: string): number {
	const records = scanVaultRecords(vaultPath);
	const tx = db.transaction((recs: VaultRecord[]) => {
		for (const rec of recs) {
			upsertRecord(db, rec);
		}
	});
	tx(records);
	return records.length;
}

export function indexSingleVaultFile(db: Database, vaultPath: string, absPath: string): void {
	const rel = relative(vaultPath, absPath).replace(/\\/g, "/");
	if (!rel.endsWith(".md") || rel.startsWith(".taku/") || rel.startsWith(".git/")) return;
	if (!existsSync(absPath)) {
		deleteRecordByPath(db, rel);
		return;
	}
	try {
		const raw = readFileSync(absPath, "utf8");
		const parsed = matter(raw);
		const fm = parsed.data as Record<string, unknown>;
		const slug = rel.split("/").pop()?.slice(0, -3) ?? "note";
		let kind = "note";
		let id = `note:${rel}`;
		let platform = "";
		if (rel.startsWith("projects/")) {
			kind = "project";
			id = `project:${slug}`;
		} else if (rel.startsWith("content/")) {
			kind = "content";
			id = `content:${rel}`;
			const parts = rel.split("/");
			platform = toStr(fm.platform, parts[1] ?? "");
		} else if (rel.startsWith("decisions/")) {
			kind = "decision";
			id = `decision:${slug}`;
		}
		upsertRecord(db, {
			id,
			kind,
			path: rel,
			title: toStr(fm.title, slug),
			platform,
			status: toStr(fm.status, "draft"),
			frontmatter_json: JSON.stringify(fm),
			body: parsed.content.trim(),
			updated_at: toStr(fm.updated, toStr(fm.date, toStr(fm.created, ""))),
		});
	} catch {
		// Ignore transient half-written files during editor saves.
	}
}

export function startVaultWatcher(vaultPath: string, db: Database): FSWatcher {
	const watcher = chokidar.watch(vaultPath, {
		ignored: (filePath) => {
			const rel = relative(vaultPath, filePath).replace(/\\/g, "/");
			if (!rel) return false;
			return (
				rel.startsWith(".taku") ||
				rel.startsWith(".git") ||
				rel.startsWith(".obsidian") ||
				rel.includes("/.")
			);
		},
		ignoreInitial: true,
		persistent: true,
		awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 },
	});

	const handleChange = (event: "add" | "change" | "unlink", absPath: string) => {
		const rel = relative(vaultPath, absPath).replace(/\\/g, "/");
		if (event === "unlink") {
			deleteRecordByPath(db, rel);
		} else if (rel.endsWith(".md")) {
			indexSingleVaultFile(db, vaultPath, absPath);
		}
		emitEvent("vault.changed", { event, path: rel });
	};

	watcher.on("add", (p) => handleChange("add", p));
	watcher.on("change", (p) => handleChange("change", p));
	watcher.on("unlink", (p) => handleChange("unlink", p));

	return watcher;
}
