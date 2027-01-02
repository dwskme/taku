import { describe, expect, test } from "bun:test";
import {
  DEFAULT_VISUAL_PALETTE,
  buildSocialCardSvg,
  readDomVisualPalette,
  wrapSvgLines,
} from "./visual-svg";

describe("visual-svg DOM-free SVG generator (#74)", () => {
  test("readDomVisualPalette falls back to DEFAULT_VISUAL_PALETTE without document", () => {
    expect(typeof document).toBe("undefined");
    expect(readDomVisualPalette()).toEqual(DEFAULT_VISUAL_PALETTE);
  });

  test("wrapSvgLines wraps long text within maxChars and caps at maxLines", () => {
    const lines = wrapSvgLines(
      "Building a Local-First Personal Studio Engine with Bun SQLite FTS5 and Svelte 5",
      24,
      3,
    );
    expect(lines).toHaveLength(3);
    expect(lines[2]?.endsWith("...")).toBe(true);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(24);
    }
  });

  test("buildSocialCardSvg produces zero <foreignObject> and wraps long headlines into <tspan>", () => {
    const svg = buildSocialCardSvg({
      kicker: "RELEASE NOTE · V0.9.0",
      headline: "Local-First Personal Studio Engine Without Any Cloud Vendor Lock-In",
      sub: "Plain Markdown vault, SQLite FTS5 search, and human-gated publishing workflows.",
      footer: "taku · studio",
      ratio: "wide",
    });

    expect(svg).toContain("<svg");
    expect(svg).toContain('viewBox="0 0 1200 630"');
    expect(svg).not.toContain("<foreignObject");
    expect(svg).toContain('<tspan x="84"');
    const tspanCount = (svg.match(/<tspan /g) ?? []).length;
    expect(tspanCount).toBeGreaterThanOrEqual(3);
  });
});
