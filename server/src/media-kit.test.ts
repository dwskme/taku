import { describe, expect, test } from "bun:test";
import { buildVhsTape, buildVoiceoverScript, VIDEO_STYLE_PRESETS } from "./media-kit.ts";

describe("media kit helpers", () => {
	test("provides 30s explainer styles, voiceover duration estimate, and VHS tape", () => {
		expect(VIDEO_STYLE_PRESETS.length).toBe(3);
		const vo = buildVoiceoverScript("Taku Demo", [
			{ time: "0:00–0:05", label: "Hook", copy: "Local first studio engine for solo builders." },
			{ time: "0:05–0:15", label: "CTA", copy: "Clone and run offline with zero paid APIs." },
		]);
		expect(vo.word_count).toBe(15);
		expect(vo.estimated_sec).toBeGreaterThan(0);
		expect(vo.markdown).toContain("## Hook");

		const tape = buildVhsTape("Taku", ["bun --version", "echo ok"], "taku.mp4");
		expect(tape).toContain('Output "taku.mp4"');
		expect(tape).toContain('Type "bun --version"');
	});
});
