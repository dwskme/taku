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

  test("generateHookVariations produces grammatical hooks for question, sentence, and noun titles (#73)", () => {
    const questionHooks = generateHookVariations("Why is X broken in local builds?", "");
    expect(questionHooks).toHaveLength(3);
    for (const h of questionHooks) {
      expect(h.hook).not.toMatch(/\bdoing Why\b/i);
      expect(h.hook).not.toContain("?");
    }

    const verbQuestionHooks = generateHookVariations("How do we index 10k markdown files?", "");
    expect(verbQuestionHooks[0]?.hook).toContain("way to index 10k markdown files");

    const sentenceHooks = generateHookVariations("Local indexing cuts rebuild latency by 80%", "");
    expect(sentenceHooks[0]?.hook).toContain(
      "Local indexing cuts rebuild latency by 80% — shipped",
    );
    expect(sentenceHooks[2]?.hook).toContain(", though it is not for every team");

    const nounHooks = generateHookVariations("SQLite FTS5 Search", "");
    expect(nounHooks[0]?.hook).toBe(
      "Shipped SQLite FTS5 Search without adding another SaaS dependency.",
    );
    expect(nounHooks[1]?.hook).toContain("doing SQLite FTS5 Search by hand");
  });

  test("generateHookVariations strips internal ? and keeps modal subject clauses intact (#73 Gate 2)", () => {
    const multiQuestion = generateHookVariations("A? B?", "");
    expect(multiQuestion).toHaveLength(3);
    for (const h of multiQuestion) {
      expect(h.hook).not.toContain("?");
    }

    const modalHooks = generateHookVariations(
      "Why teams should stop building custom SaaS dashboards",
      "",
    );
    expect(modalHooks[0]?.hook).toContain("Teams should stop building custom SaaS dashboards");
    expect(modalHooks[0]?.hook).not.toMatch(/\bShould\b/);
  });
});
