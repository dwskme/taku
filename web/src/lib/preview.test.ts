import { describe, expect, test } from "bun:test";
import { lintLinkedIn, parseFrontmatter, splitXThread } from "./preview";

describe("taku-wasm preview contract", () => {
  test("parses YAML frontmatter and body", () => {
    const raw = `---\ntitle: "Ship Taku"\nplatform: linkedin\ntags: ["oss", "local-first"]\n---\n\nFirst line.`;
    const parsed = parseFrontmatter(raw);
    expect(parsed.errors).toEqual([]);
    expect(parsed.frontmatter.title).toBe("Ship Taku");
    expect(parsed.frontmatter.platform).toBe("linkedin");
    expect(parsed.frontmatter.tags).toEqual(["oss", "local-first"]);
    expect(parsed.body.trim()).toBe("First line.");
  });

  test("flags LinkedIn fold and hype phrasing", () => {
    const longText = `Excited to announce something new!\n\n${"a".repeat(250)}`;
    const lint = lintLinkedIn(longText);
    expect(lint.overFold).toBe(true);
    expect(lint.warnings.length).toBeGreaterThan(0);
  });

  test("splits X thread into <= 280 char posts", () => {
    const text = `${"word ".repeat(60).trim()}\n\nSecond post.`;
    const thread = splitXThread(text);
    expect(thread.length).toBeGreaterThanOrEqual(2);
    for (const post of thread) {
      expect(post.length).toBeLessThanOrEqual(280);
    }
  });
});
