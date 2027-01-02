import { loadAiRouting } from "./ai-routing.ts";
import { loadSettings } from "./config.ts";
import { listTones } from "./tones.ts";
import { BadRequestError } from "./vault.ts";

export interface ProseLintPack {
	id: string;
	name: string;
	description: string;
	banned_phrases: string[];
	max_sentence_words: number;
}

export const PROSE_LINT_PACKS: ProseLintPack[] = [
	{
		id: "strict-devlog",
		name: "Strict Devlog",
		description: "Zero hype, short sentences, concrete shipped changes.",
		banned_phrases: ["game-changer", "revolutionary", "excited to share", "thrilled to", "delve"],
		max_sentence_words: 28,
	},
	{
		id: "calm-editorial",
		name: "Calm Editorial",
		description: "Quiet, measured prose without exclamation marks or filler.",
		banned_phrases: ["insane", "mind-blowing", "crush it", "supercharge", "unleash"],
		max_sentence_words: 32,
	},
	{
		id: "hn-dry",
		name: "HN Dry",
		description: "Skeptical builder tone: strip adjectives and marketing verbs.",
		banned_phrases: ["seamless", "cutting-edge", "next-gen", "10x", "effortless"],
		max_sentence_words: 26,
	},
];

export function lintWithPack(
	text: string,
	packId: string,
): { pack: string; issues: string[]; passed: boolean } {
	const pack = PROSE_LINT_PACKS.find((p) => p.id === packId);
	if (!pack) throw new BadRequestError(`Unknown lint pack: ${packId}`);

	const issues: string[] = [];
	const lower = text.toLowerCase();
	for (const phrase of pack.banned_phrases) {
		if (lower.includes(phrase.toLowerCase())) {
			issues.push(`Avoid "${phrase}" (${pack.name}).`);
		}
	}

	const sentences = text
		.split(/[.!?]+/)
		.map((s) => s.trim())
		.filter(Boolean);
	for (const sentence of sentences) {
		const wordCount = sentence.split(/\s+/).filter(Boolean).length;
		if (wordCount > pack.max_sentence_words) {
			issues.push(
				`Sentence has ${wordCount} words (max ${pack.max_sentence_words}): "${sentence.slice(0, 48)}..."`,
			);
		}
	}

	return {
		pack: pack.id,
		issues,
		passed: issues.length === 0,
	};
}

function redactSecrets(input: unknown): unknown {
	if (Array.isArray(input)) return input.map(redactSecrets);
	if (input && typeof input === "object") {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(input)) {
			if (/(token|secret|password|api_?key|authorization)/i.test(k)) {
				out[k] = "[REDACTED]";
			} else {
				out[k] = redactSecrets(v);
			}
		}
		return out;
	}
	return input;
}

export function exportPortableConfig(configPath: string, vaultPath: string) {
	const settings = loadSettings(configPath).settings;
	const routing = loadAiRouting(vaultPath);
	const tones = listTones(vaultPath).map((t) => ({
		slug: t.slug,
		name: t.name,
		visual_theme: t.visual_theme,
	}));

	return {
		exported_at: new Date().toISOString(),
		settings: redactSecrets(settings),
		ai_routing: redactSecrets(routing),
		tones,
		lint_packs: PROSE_LINT_PACKS.map((p) => p.id),
	};
}
