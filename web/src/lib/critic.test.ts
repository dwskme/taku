import { describe, expect, test } from "bun:test";
import { generateHookVariations, scoreDraft } from "./critic";

describe("draft critic and A/B hook tester", () => {
  test("penalizes hype and rewards concrete limits and metrics", () => {
    const hyped = scoreDraft(
      "Today I am thrilled to share a revolutionary game-changer that will unleash 10x synergy!",
      "linkedin",
    );
    const grounded = scoreDraft(
      "Cut local index rebuilds from 1800ms to 140ms using `sqlite` FTS5.\n\nHonest limit: single-writer only, so multi-user cloud sync is out of scope.",
      "linkedin",
    );

    expect(grounded.total).toBeGreaterThan(hyped.total);
    expect(grounded.axes.length).toBe(5);
    expect(grounded.personas.length).toBe(3);
    expect(hyped.findings.some((f) => f.toLowerCase().includes("hype"))).toBe(true);
  });

  test("generates 3 distinct hook variations", () => {
    const hooks = generateHookVariations("Local Studio", "Built a fast local engine.");
    expect(hooks.length).toBe(3);
    expect(new Set(hooks.map((h) => h.hook)).size).toBe(3);
  });
});
