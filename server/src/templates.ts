import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import matter from "gray-matter";
import { BadRequestError, NotFoundError, sanitizeSlug, validateSlug } from "./vault.ts";

export interface ContentTemplate {
	slug: string;
	name: string;
	platform: string;
	description: string;
	builtin: boolean;
	frontmatter: Record<string, string>;
	body: string;
	path?: string;
}

export interface ContentTemplateInput {
	slug?: string;
	name: string;
	platform?: string;
	description?: string;
	frontmatter?: Record<string, string>;
	body: string;
}

export interface ProseLintResult {
	words: number;
	reading_minutes: number;
	warnings: string[];
	ai_cliches: string[];
	vale_used: boolean;
}

const BUILTIN_TEMPLATES: ContentTemplate[] = [
	{
		slug: "linkedin",
		name: "LinkedIn Engineering Post",
		platform: "linkedin",
		description: "Hook-first engineering story with concrete build details and honest limit.",
		builtin: true,
		frontmatter: { platform: "linkedin", status: "draft" },
		body: `One concrete problem we hit this week:\n\nWhat we built instead:\n- Detail 1\n- Detail 2\n\nHonest trade-off: `,
	},
	{
		slug: "x",
		name: "X Technical Thread",
		platform: "x",
		description: "Short numbered posts under 280 characters each.",
		builtin: true,
		frontmatter: { platform: "x", status: "draft" },
		body: `1/ The problem in one crisp sentence.\n\n2/ How the architecture works locally.\n\n3/ What broke first and how we fixed it.`,
	},
	{
		slug: "reddit",
		name: "Reddit Show-off",
		platform: "reddit",
		description: "Direct technical write-up with stack, benchmarks, and repo link.",
		builtin: true,
		frontmatter: { platform: "reddit", status: "draft" },
		body: `## What I built\n\n## Why\n\n## Stack & Trade-offs\n\n## Repo`,
	},
	{
		slug: "blog",
		name: "Engineering Case Study",
		platform: "blog",
		description: "Long-form article or samirkc.dev MDX case study.",
		builtin: true,
		frontmatter: { platform: "blog", status: "draft" },
		body: `> **Core problem:** \n\n## Architecture\n\n## Decisions & Trade-offs\n\n## Validation`,
	},
	{
		slug: "youtube",
		name: "YouTube Script / Devlog",
		platform: "youtube",
		description: "Hook, demo beats, and call to action for a video walkthrough.",
		builtin: true,
		frontmatter: { platform: "youtube", status: "draft" },
		body: `## 0:00 Hook\n\n## 0:15 Live Demo\n\n## 2:00 Architecture Breakdown\n\n## Outro`,
	},
	{
		slug: "newsletter",
		name: "Weekly Dispatch / Newsletter",
		platform: "newsletter",
		description: "Calm weekly engineering notes: what shipped, what I read, what's next.",
		builtin: true,
		frontmatter: { platform: "newsletter", status: "draft" },
		body: `## What Shipped\n\n## Worth Reading\n\n## Next Week`,
	},
	{
		slug: "changelog",
		name: "Release Changelog",
		platform: "changelog",
		description: "Structured Added / Changed / Fixed release notes.",
		builtin: true,
		frontmatter: { platform: "changelog", status: "draft" },
		body: `## Added\n-\n\n## Changed\n-\n\n## Fixed\n-`,
	},
];

const BUILTIN_SLUGS = new Set(BUILTIN_TEMPLATES.map((t) => t.slug));

const AI_CLICHE_PATTERNS: Array<{ label: string; re: RegExp }> = [
	{ label: "delve", re: /\bdelve(?:s|d|ing)?\b/i },
	{ label: "tapestry", re: /\btapestry\b/i },
	{ label: "game-changer", re: /\bgame[- ]changer\b/i },
	{ label: "revolutionize", re: /\brevolutioniz(?:e|es|ed|ing)\b/i },
	{ label: "in today's fast-paced", re: /\bin today'?s fast[- ]paced\b/i },
	{ label: "unlock the power", re: /\bunlock the power\b/i },
	{ label: "seamless", re: /\bseamless(?:ly)?\b/i },
	{ label: "leverage", re: /\bleverag(?:e|es|ed|ing)\b/i },
	{ label: "cutting-edge", re: /\bcutting[- ]edge\b/i },
	{ label: "testament to", re: /\btestament to\b/i },
	{ label: "it's worth noting", re: /\bit'?s worth noting\b/i },
	{ label: "in conclusion", re: /\bin conclusion\b/i },
	{ label: "elevate your", re: /\belevate your\b/i },
	{ label: "ever-evolving", re: /\bever[- ]evolving\b/i },
	{ label: "dive deep", re: /\bdive deep\b/i },
	{ label: "moreover", re: /\bmoreover\b/i },
	{ label: "furthermore", re: /\bfurthermore\b/i },
	{ label: "paramount", re: /\bparamount\b/i },
	{ label: "holistic", re: /\bholistic\b/i },
	{ label: "synergy", re: /\bsynerg(?:y|ies|ize)\b/i },
	{ label: "pivotal", re: /\bpivotal\b/i },
	{ label: "navigate the complexities", re: /\bnavigate the complexities\b/i },
];

export function listTemplates(vaultPath: string): ContentTemplate[] {
	const bySlug = new Map<string, ContentTemplate>();
	for (const t of BUILTIN_TEMPLATES) {
		bySlug.set(t.slug, t);
	}

	const dir = join(vaultPath, "templates");
	if (existsSync(dir)) {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (!entry.isFile() || !entry.name.endsWith(".md") || entry.name.length <= 3) continue;
			const slug = entry.name.slice(0, -3);
			try {
				const raw = readFileSync(join(dir, entry.name), "utf8");
				const parsed = matter(raw);
				const fm = parsed.data as Record<string, unknown>;
				const stringFm: Record<string, string> = {};
				for (const [k, v] of Object.entries(fm)) {
					if (typeof v === "string") stringFm[k] = v;
				}
				bySlug.set(slug, {
					slug,
					name: typeof fm.name === "string" && fm.name.trim() ? fm.name.trim() : slug,
					platform:
						typeof fm.platform === "string" && fm.platform.trim() ? fm.platform.trim() : slug,
					description: typeof fm.description === "string" ? fm.description : "",
					builtin: false,
					frontmatter: stringFm,
					body: parsed.content.trim(),
					path: `templates/${slug}.md`,
				});
			} catch {
				// Skip unreadable template.
			}
		}
	}

	return Array.from(bySlug.values());
}

export function createTemplate(vaultPath: string, input: ContentTemplateInput): ContentTemplate {
	const name = input.name?.trim();
	if (!name) throw new BadRequestError("Template name is required");
	const slug = input.slug?.trim() || sanitizeSlug(name);
	validateSlug(slug);
	const platform = input.platform?.trim() ? sanitizeSlug(input.platform) : slug;
	validateSlug(platform);

	const dir = join(vaultPath, "templates");
	mkdirSync(dir, { recursive: true });

	const fm: Record<string, string> = {
		...(input.frontmatter ?? {}),
		name,
		platform,
		description: input.description?.trim() ?? "",
	};
	const rendered = matter.stringify(`${(input.body ?? "").trim()}\n`, fm);
	writeFileSync(join(dir, `${slug}.md`), rendered, "utf8");

	return {
		slug,
		name,
		platform,
		description: fm.description,
		builtin: false,
		frontmatter: fm,
		body: (input.body ?? "").trim(),
		path: `templates/${slug}.md`,
	};
}

export function deleteTemplate(vaultPath: string, slug: string): { ok: true; deleted: string } {
	validateSlug(slug);
	const filePath = join(vaultPath, "templates", `${slug}.md`);
	if (!existsSync(filePath)) {
		if (BUILTIN_SLUGS.has(slug)) {
			throw new BadRequestError(`Built-in template '${slug}' cannot be deleted`);
		}
		throw new NotFoundError(`Template not found: ${slug}`);
	}
	rmSync(filePath);
	return { ok: true, deleted: slug };
}

function stripMarkdownSyntaxForLint(raw: string): string {
	return raw
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/`[^`]+`/g, " ")
		.replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
		.replace(/<[^>]+>/g, " ")
		.split(/\r?\n/)
		.filter((line) => !line.trim().startsWith("|"))
		.join("\n");
}

export function lintContentProse(body: string, title = "", platform = ""): ProseLintResult {
	const cleanedBody = stripMarkdownSyntaxForLint(body);
	const combined = `${title}\n${cleanedBody}`.trim();
	const words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
	const reading_minutes = words > 0 ? Math.max(1, Math.ceil(words / 220)) : 0;

	const warnings: string[] = [];
	const ai_cliches: string[] = [];

	if (!body.trim()) {
		warnings.push("Draft body is empty.");
	}

	for (const { label, re } of AI_CLICHE_PATTERNS) {
		if (re.test(combined)) {
			ai_cliches.push(label);
		}
	}
	if (ai_cliches.length > 0) {
		warnings.push(
			`AI-slop phrasing detected (${ai_cliches.join(", ")}) — rewrite in plain active voice.`,
		);
	}

	const sentences = cleanedBody
		.split(/[.!?]+/)
		.map((s) => s.trim())
		.filter(Boolean);
	const longSentences = sentences.filter((s) => s.split(/\s+/).length > 38);
	if (longSentences.length > 0) {
		warnings.push(`${longSentences.length} sentence(s) exceed 38 words — split for readability.`);
	}

	const exclamations = (cleanedBody.match(/!/g) ?? []).length;
	if (exclamations >= 4) {
		warnings.push(`High exclamation count (${exclamations}) — dial back hype.`);
	}

	const normalizedPlatform = platform.trim().toLowerCase();
	if (normalizedPlatform === "linkedin" && body.trim()) {
		const firstFold = body.trim().split(/\n\s*\n/)[0] ?? "";
		if (firstFold.length > 210) {
			warnings.push(
				`LinkedIn opening paragraph is ${firstFold.length} chars (recommended <= 210 before "see more" fold).`,
			);
		}
		if (body.length > 3000) {
			warnings.push(`LinkedIn post exceeds 3,000-character limit (${body.length} chars).`);
		}
	} else if (normalizedPlatform === "x" && body.trim()) {
		const tweets = body
			.trim()
			.split(/\n\s*\n/)
			.map((t) => t.trim())
			.filter(Boolean);
		const overLimit = tweets.filter((t) => t.length > 280);
		if (overLimit.length > 0) {
			warnings.push(`${overLimit.length} X post(s) exceed the 280-character limit.`);
		}
	}

	let vale_used = false;
	const valeBin = Bun.which("vale");
	if (valeBin && body.trim()) {
		const tmpFile = join(tmpdir(), `taku-lint-${Date.now()}.md`);
		try {
			writeFileSync(tmpFile, body, "utf8");
			const proc = Bun.spawnSync([valeBin, "--output=JSON", tmpFile], {
				stdout: "pipe",
				stderr: "pipe",
				timeout: 2_000,
			});
			const out = new TextDecoder().decode(proc.stdout).trim();
			if (out.startsWith("{")) {
				const parsed = JSON.parse(out) as Record<
					string,
					Array<{ Message?: string; Check?: string }>
				>;
				const alerts = Object.values(parsed).flat();
				vale_used = true;
				for (const alert of alerts.slice(0, 6)) {
					if (alert?.Message) {
						warnings.push(`Vale (${alert.Check ?? "style"}): ${alert.Message}`);
					}
				}
			}
		} catch {
			// Ignore Vale failures when no .vale.ini is configured.
		} finally {
			try {
				rmSync(tmpFile, { force: true });
			} catch {}
		}
	}

	return {
		words,
		reading_minutes,
		warnings,
		ai_cliches,
		vale_used,
	};
}
