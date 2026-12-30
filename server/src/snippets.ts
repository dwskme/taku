import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import matter from "gray-matter";
import { BadRequestError, isTemplateFilename, NotFoundError, sanitizeSlug, validateSlug } from "./vault.ts";

export interface SnippetRecord {
	slug: string;
	title: string;
	kind: "snippet" | "prompt";
	language: string;
	tags: string[];
	body: string;
	updated: string;
	path: string;
}

export interface SnippetCreate {
	slug?: string;
	title: string;
	kind?: "snippet" | "prompt";
	language?: string;
	tags?: string[];
	body?: string;
	content?: string;
}

function parseTags(raw: unknown): string[] {
	if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
	if (typeof raw === "string") {
		return raw
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
	}
	return [];
}

export function listSnippets(vaultPath: string): SnippetRecord[] {
	const dir = join(vaultPath, "snippets");
	if (!existsSync(dir)) return [];
	const out: SnippetRecord[] = [];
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
			const parsed = matter(raw);
			const fm = parsed.data as Record<string, unknown>;
			out.push({
				slug,
				title: typeof fm.title === "string" && fm.title.trim() ? fm.title.trim() : slug,
				kind: fm.kind === "prompt" ? "prompt" : "snippet",
				language: typeof fm.language === "string" ? fm.language : "markdown",
				tags: parseTags(fm.tags),
				body: parsed.content.trim(),
				updated: typeof fm.updated === "string" ? fm.updated : "",
				path: `snippets/${slug}.md`,
			});
		} catch {
			// Skip unreadable snippet.
		}
	}
	return out.sort((a, b) => (b.updated || "").localeCompare(a.updated || "") || a.slug.localeCompare(b.slug));
}

export function createSnippet(vaultPath: string, input: SnippetCreate): SnippetRecord {
	const title = input.title?.trim();
	if (!title) throw new BadRequestError("Snippet title is required");
	const slug = input.slug?.trim() || sanitizeSlug(title);
	validateSlug(slug);

	const kind: "snippet" | "prompt" = input.kind === "prompt" ? "prompt" : "snippet";
	const language = input.language?.trim() || (kind === "prompt" ? "markdown" : "text");
	const tags = Array.isArray(input.tags)
		? input.tags.map((t) => String(t).trim()).filter(Boolean)
		: [];
	const updated = new Date().toISOString().slice(0, 10);
	const body = (input.body ?? input.content ?? "").trim();

	const dir = join(vaultPath, "snippets");
	mkdirSync(dir, { recursive: true });
	const rendered = matter.stringify(`${body}\n`, {
		title,
		kind,
		language,
		tags,
		updated,
	});
	writeFileSync(join(dir, `${slug}.md`), rendered, "utf8");

	return {
		slug,
		title,
		kind,
		language,
		tags,
		body,
		updated,
		path: `snippets/${slug}.md`,
	};
}

export function deleteSnippet(vaultPath: string, slug: string): { ok: true; deleted: string } {
	validateSlug(slug);
	const filePath = join(vaultPath, "snippets", `${slug}.md`);
	if (!existsSync(filePath)) {
		throw new NotFoundError(`Snippet not found: ${slug}`);
	}
	rmSync(filePath);
	return { ok: true, deleted: slug };
}
