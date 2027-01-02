import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composePrePrompt, deleteTone, listTones, saveTone } from "./tones.ts";

describe("tones", () => {
	test("auto-seeds starter presets and supports save/delete", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-tones-"));
		try {
			const seeded = listTones(dir);
			expect(seeded.length).toBeGreaterThanOrEqual(5);
			expect(seeded.some((t) => t.slug === "direct-devlog")).toBe(true);
			expect(seeded.some((t) => t.slug === "calm-minimal" && t.visual_theme === "paper")).toBe(
				true,
			);

			const saved = saveTone(dir, "custom-lab", {
				name: "Custom Lab",
				visual_theme: "ink",
				summary: "Short lab notes.",
				prompt: "Be terse and cite numbers.",
			});
			expect(saved.source).toBe("vault");
			expect(listTones(dir).some((t) => t.slug === "custom-lab")).toBe(true);

			const pre = composePrePrompt(saved, "reddit", "taku");
			expect(pre).toContain("[Tone: Custom Lab | Visual theme: ink | Platform: reddit]");
			expect(pre).toContain("[Project: taku]");
			expect(pre).toContain("Be terse and cite numbers.");

			const removed = deleteTone(dir, "custom-lab");
			expect(removed.deleted).toBe("custom-lab");
			expect(listTones(dir).some((t) => t.slug === "custom-lab")).toBe(false);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
