import { describe, expect, test } from "bun:test";
import { renderVisualPreset } from "./visual-presets.ts";

describe("visual-presets (#74)", () => {
	test("og-1200x630 wraps long title/subtitle into <tspan> lines without theme: footer", () => {
		const res = renderVisualPreset(
			"og-1200x630",
			"Building a Local-First Personal Studio Engine with Bun, SQLite FTS5, and Svelte 5",
			"Plain Markdown files, zero vendor lock-in, and deterministic human-gated publishing workflows.",
			"ink",
		);
		expect(res.preset_id).toBe("og-1200x630");
		expect(res.source).toContain("<svg");
		expect(res.source).toContain('<tspan x="120"');
		expect(res.source).not.toContain("<foreignObject");
		expect(res.source).not.toContain("theme:");
		// Ensure multiple wrapped tspan lines exist
		const tspanCount = (res.source.match(/<tspan /g) ?? []).length;
		expect(tspanCount).toBeGreaterThanOrEqual(4);
	});
});
