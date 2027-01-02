import { describe, expect, test } from "bun:test";
import { renderVisualPreset, VISUAL_PRESETS } from "./visual-presets.ts";

describe("visual presets", () => {
	test("renders all starter presets cleanly for ink and paper themes", () => {
		for (const preset of VISUAL_PRESETS) {
			const ink = renderVisualPreset(preset.id, "Taku Engine", "Local-first", "ink");
			const paper = renderVisualPreset(preset.id, "Taku Engine", "Local-first", "paper");
			expect(ink.source.length).toBeGreaterThan(20);
			expect(paper.source.length).toBeGreaterThan(20);
			expect(ink.filename).toEndWith(`.${preset.extension}`);
		}
		expect(() => renderVisualPreset("nonexistent", "Test")).toThrow();
	});
});
