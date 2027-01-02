import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import matter from "gray-matter";
import { BadRequestError, NotFoundError, validateSlug } from "./vault.ts";

export interface TonePreset {
	slug: string;
	name: string;
	visual_theme: "ink" | "paper";
	summary: string;
	prompt: string;
	source: "builtin" | "vault";
}

export interface TonePresetInput {
	slug?: string;
	name: string;
	visual_theme?: "ink" | "paper";
	summary?: string;
	prompt: string;
}

const STARTER_TONES: Omit<TonePreset, "source">[] = [
	{
		slug: "direct-devlog",
		name: "Direct Devlog",
		visual_theme: "ink",
		summary: "Concrete shipped changes, short lines, one honest trade-off.",
		prompt:
			"Write like a solo engineer logging what actually shipped. Lead with the change, name one concrete constraint or trade-off, skip hype and filler.",
	},
	{
		slug: "calm-minimal",
		name: "Calm Minimal",
		visual_theme: "paper",
		summary: "Quiet editorial voice with generous breathing room and zero exclamation marks.",
		prompt:
			"Use plain, calm sentences. Keep paragraphs short (1-2 lines). Prefer exact nouns over adjectives. Never shout or use clickbait hooks.",
	},
	{
		slug: "sharp-contrarian",
		name: "Sharp Contrarian",
		visual_theme: "ink",
		summary: "Challenge a default industry habit with evidence and where it breaks down.",
		prompt:
			"Open by naming the default habit you disagree with. Back it up with a concrete failure mode from real work. State where your take stops applying.",
	},
	{
		slug: "show-hn",
		name: "Show HN",
		visual_theme: "paper",
		summary: "Dry, technical, builder-to-builder framing with clear limits and local setup.",
		prompt:
			"Write for skeptical technical readers. State what it does in sentence 1, how it works under the hood in sentence 2-3, and name current limits upfront.",
	},
	{
		slug: "story",
		name: "Build Story",
		visual_theme: "paper",
		summary: "Start from a tiny friction point, show the pivot, end on one lesson.",
		prompt:
			"Anchor on a specific moment of friction. Contrast the messy workaround with the simpler fix. End with one sharp takeaway someone can reuse today.",
	},
];

function tonesDir(vaultPath: string): string {
	return join(vaultPath, "prompts", "tones");
}

function normalizeTheme(raw: unknown): "ink" | "paper" {
	return raw === "paper" ? "paper" : "ink";
}

function renderToneMarkdown(tone: Omit<TonePreset, "source">): string {
	const safeName = tone.name.replace(/"/g, '\\"');
	const safeSummary = tone.summary.replace(/"/g, '\\"');
	return `---
name: "${safeName}"
visual_theme: "${tone.visual_theme}"
summary: "${safeSummary}"
---

${tone.prompt.trim()}
`;
}

export function ensureStarterTones(vaultPath: string): void {
	const dir = tonesDir(vaultPath);
	mkdirSync(dir, { recursive: true });
	for (const starter of STARTER_TONES) {
		const path = join(dir, `${starter.slug}.md`);
		if (!existsSync(path)) {
			writeFileSync(path, renderToneMarkdown(starter), "utf8");
		}
	}
}

export function listTones(vaultPath: string): TonePreset[] {
	ensureStarterTones(vaultPath);
	const dir = tonesDir(vaultPath);
	const builtinSlugs = new Set(STARTER_TONES.map((t) => t.slug));
	const files = readdirSync(dir)
		.filter((f) => f.endsWith(".md"))
		.sort();

	const tones: TonePreset[] = [];
	for (const file of files) {
		const slug = file.slice(0, -3);
		const raw = readFileSync(join(dir, file), "utf8");
		const parsed = matter(raw);
		const name = typeof parsed.data.name === "string" ? parsed.data.name : slug;
		const summary = typeof parsed.data.summary === "string" ? parsed.data.summary : "";
		tones.push({
			slug,
			name,
			visual_theme: normalizeTheme(parsed.data.visual_theme),
			summary,
			prompt: parsed.content.trim(),
			source: builtinSlugs.has(slug) ? "builtin" : "vault",
		});
	}
	return tones;
}

export function saveTone(vaultPath: string, slugParam: string, input: TonePresetInput): TonePreset {
	const slug = slugParam.trim();
	validateSlug(slug);
	const name = input.name.trim();
	const prompt = input.prompt.trim();
	if (!name) throw new BadRequestError("Tone name is required");
	if (!prompt) throw new BadRequestError("Tone prompt is required");

	const dir = tonesDir(vaultPath);
	mkdirSync(dir, { recursive: true });
	const visual_theme = normalizeTheme(input.visual_theme);
	const summary = (input.summary ?? "").trim();
	const md = renderToneMarkdown({ slug, name, visual_theme, summary, prompt });
	writeFileSync(join(dir, `${slug}.md`), md, "utf8");

	const builtinSlugs = new Set(STARTER_TONES.map((t) => t.slug));
	return {
		slug,
		name,
		visual_theme,
		summary,
		prompt,
		source: builtinSlugs.has(slug) ? "builtin" : "vault",
	};
}

export function deleteTone(vaultPath: string, slugParam: string): { deleted: string } {
	const slug = slugParam.trim();
	validateSlug(slug);
	const path = join(tonesDir(vaultPath), `${slug}.md`);
	if (!existsSync(path)) {
		throw new NotFoundError(`Tone preset '${slug}' not found`);
	}
	rmSync(path);
	return { deleted: slug };
}

export function composePrePrompt(tone: TonePreset, platform: string, project?: string): string {
	const lines = [
		`[Tone: ${tone.name} | Visual theme: ${tone.visual_theme} | Platform: ${platform || "linkedin"}]`,
	];
	if (project?.trim()) {
		lines.push(`[Project: ${project.trim()}]`);
	}
	lines.push(tone.prompt.trim());
	return lines.join("\n");
}
