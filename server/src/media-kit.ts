export interface VideoStylePreset {
	id: string;
	name: string;
	duration_sec: number;
	engine: "vhs" | "hyperframes" | "ffmpeg";
	hint: string;
	beats: Array<{ time: string; label: string; copy: string }>;
}

export const VIDEO_STYLE_PRESETS: VideoStylePreset[] = [
	{
		id: "terminal-vhs",
		name: "Terminal VHS Demo (30s)",
		duration_sec: 30,
		engine: "vhs",
		hint: "Crisp CLI recording from a .tape script — zero screen-capture lag.",
		beats: [
			{ time: "0:00–0:05", label: "Hook", copy: "One command to launch locally." },
			{ time: "0:05–0:20", label: "Demo", copy: "Show real CLI output and instant result." },
			{ time: "0:20–0:30", label: "CTA", copy: "Plain files, MIT licensed, zero cloud lock-in." },
		],
	},
	{
		id: "hyperframes-motion",
		name: "HyperFrames Motion Explainer (30s)",
		duration_sec: 30,
		engine: "hyperframes",
		hint: "HTML/CSS kinetic captions + product clips (Apache 2.0, local render).",
		beats: [
			{ time: "0:00–0:06", label: "Problem", copy: "Name the exact friction in 1 line." },
			{ time: "0:06–0:22", label: "Flow", copy: "Animate 2–3 real UI states with crisp text." },
			{ time: "0:22–0:30", label: "Proof", copy: "Close on the concrete outcome + repo URL." },
		],
	},
	{
		id: "split-demo",
		name: "Split Screen Before/After (30s)",
		duration_sec: 30,
		engine: "ffmpeg",
		hint: "Fast side-by-side comparison stitched locally with FFmpeg.",
		beats: [
			{ time: "0:00–0:08", label: "Before", copy: "Show the slow manual workaround." },
			{ time: "0:08–0:22", label: "After", copy: "Show the automated local run." },
			{ time: "0:22–0:30", label: "Takeaway", copy: "One honest limit + link." },
		],
	},
];

export function buildVoiceoverScript(
	title: string,
	beats: Array<{ time: string; label: string; copy: string }>,
): { markdown: string; estimated_sec: number; word_count: number } {
	const cleanBeats = beats
		.map((b) => ({
			time: (b.time || "").trim(),
			label: (b.label || "Beat").trim(),
			copy: (b.copy || "").trim(),
		}))
		.filter((b) => b.copy.length > 0);

	const fullText = cleanBeats.map((b) => b.copy).join(" ");
	const wordCount = fullText ? fullText.split(/\s+/).filter(Boolean).length : 0;
	const estimatedSec = Math.max(0, Math.round(wordCount / 2.4));

	const lines = [
		`# Voiceover Script — ${title.trim() || "Product Demo"}`,
		"",
		`- Words: ${wordCount}`,
		`- Estimated duration: ~${estimatedSec}s (at ~2.4 words/sec)`,
		"",
		...cleanBeats.map((b) => `## ${b.label}${b.time ? ` (${b.time})` : ""}\n${b.copy}\n`),
	];

	return {
		markdown: lines.join("\n").trim(),
		estimated_sec: estimatedSec,
		word_count: wordCount,
	};
}

export function buildVhsTape(title: string, commands: string[], outputFile = "demo.mp4"): string {
	const cleanCommands = commands.map((c) => c.trim()).filter(Boolean);
	const lines = [
		`Output "${outputFile}"`,
		"Set Shell \"zsh\"",
		"Set FontSize 16",
		"Set Width 1280",
		"Set Height 720",
		"Set Padding 24",
		`# ${title.trim() || "Demo"}`,
		"",
	];
	for (const cmd of cleanCommands.length > 0 ? cleanCommands : ["echo \"Ready\""]) {
		lines.push(`Type ${JSON.stringify(cmd)}`);
		lines.push("Enter");
		lines.push("Sleep 1.5s");
	}
	return lines.join("\n");
}
