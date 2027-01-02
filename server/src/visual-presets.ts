import { BadRequestError } from "./vault.ts";

export interface VisualPresetDef {
	id: string;
	name: string;
	tool: "takumi" | "typst" | "d2" | "mermaid";
	dimensions: string;
	extension: string;
	hint: string;
}

export const VISUAL_PRESETS: VisualPresetDef[] = [
	{
		id: "og-1200x630",
		name: "Social OG Card (1200×630)",
		tool: "takumi",
		dimensions: "1200×630",
		extension: "svg",
		hint: "Clean editorial card for LinkedIn, X, and blog OG tags.",
	},
	{
		id: "typst-carousel",
		name: "Typst Carousel Deck",
		tool: "typst",
		dimensions: "1080×1350",
		extension: "typ",
		hint: "4:5 multi-slide LinkedIn carousel source — compile locally with typst.",
	},
	{
		id: "d2-arch",
		name: "D2 Architecture Diagram",
		tool: "d2",
		dimensions: "auto",
		extension: "d2",
		hint: "3-node local-first architecture diagram with clean arrows.",
	},
	{
		id: "mermaid-flow",
		name: "Mermaid Workflow Chart",
		tool: "mermaid",
		dimensions: "auto",
		extension: "mmd",
		hint: "Inline flowchart compatible with GitHub, Obsidian, and Studio.",
	},
];

function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function wrapSvgLines(text: string, maxChars: number, maxLines = 4): string[] {
	const words = text.trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return [""];
	const lines: string[] = [];
	let current = "";
	for (const word of words) {
		const candidate = current ? `${current} ${word}` : word;
		if (candidate.length <= maxChars) {
			current = candidate;
		} else {
			if (current) lines.push(current);
			current = word;
			if (lines.length >= maxLines) break;
		}
	}
	if (current && lines.length < maxLines) {
		lines.push(current);
	} else if (current && lines.length === maxLines) {
		const last = lines[maxLines - 1];
		if (!last.endsWith("...")) {
			lines[maxLines - 1] =
				last.length > maxChars - 3
					? `${last.slice(0, Math.max(1, maxChars - 3)).trim()}...`
					: `${last}...`;
		}
	}
	return lines;
}

export function renderVisualPreset(
	presetId: string,
	titleInput: string,
	subtitleInput = "",
	theme: "ink" | "paper" = "ink",
): { preset_id: string; tool: string; source: string; filename: string } {
	const preset = VISUAL_PRESETS.find((p) => p.id === presetId);
	if (!preset) {
		throw new BadRequestError(`Unknown visual preset: ${presetId}`);
	}
	const title = titleInput.trim() || "Untitled Visual";
	const subtitle = subtitleInput.trim() || "Local-first engineering note";
	const bg = theme === "paper" ? "#f8f8f6" : "#0e0f12";
	const fg = theme === "paper" ? "#17181c" : "#f2f3f5";
	const muted = theme === "paper" ? "#5a5f6b" : "#98a0ae";
	const accent = theme === "paper" ? "#2b5ce6" : "#5b8def";

	let source = "";
	if (preset.id === "og-1200x630") {
		const titleLines = wrapSvgLines(title, 26, 3);
		const subtitleLines = wrapSvgLines(subtitle, 52, 3);
		const titleStartY = titleLines.length >= 3 ? 190 : 230;
		const titleLineHeight = 72;
		const subtitleStartY = titleStartY + titleLines.length * titleLineHeight + 24;
		const titleTspans = titleLines
			.map(
				(line, idx) =>
					`<tspan x="120" dy="${idx === 0 ? 0 : titleLineHeight}">${escapeXml(line)}</tspan>`,
			)
			.join("");
		const subtitleTspans = subtitleLines
			.map(
				(line, idx) =>
					`<tspan x="120" dy="${idx === 0 ? 0 : 42}">${escapeXml(line)}</tspan>`,
			)
			.join("");
		source = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${bg}" />
  <rect x="72" y="72" width="1056" height="486" rx="16" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2" />
  <text x="120" y="${titleStartY}" fill="${fg}" font-family="Georgia, serif" font-size="60" font-weight="600">${titleTspans}</text>
  <text x="120" y="${subtitleStartY}" fill="${muted}" font-family="system-ui, sans-serif" font-size="30">${subtitleTspans}</text>
</svg>`;
	} else if (preset.id === "typst-carousel") {
		source = `#set page(width: 1080pt, height: 1350pt, margin: 84pt, fill: rgb("${bg}"))
#set text(fill: rgb("${fg}"), size: 34pt)

= ${title}
#text(fill: rgb("${muted}"), size: 24pt)[${subtitle}]

#pagebreak()
== 1. Problem
State the concrete workflow friction in two short lines.

#pagebreak()
== 2. Honest Limit
Name one trade-off so readers trust the takeaway.
`;
	} else if (preset.id === "d2-arch") {
		source = `# theme: ${theme}
title: "${title}"
input: Markdown Vault
engine: Local CLI / MCP
output: Approved Artifact

input -> engine: read
engine -> output: verify & export
`;
	} else {
		source = `flowchart LR
  A["${title.replace(/"/g, "'")}"] --> B["${subtitle.replace(/"/g, "'")}"]
  B --> C["Pending Approval"]
`;
	}

	const safeSlug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "") || "visual";
	return {
		preset_id: preset.id,
		tool: preset.tool,
		source,
		filename: `${safeSlug}-${preset.id}.${preset.extension}`,
	};
}
