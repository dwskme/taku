import { describe, expect, test } from "bun:test";
import { cleanReadme, lintLinkedIn, parseFrontmatter, splitXThread } from "./preview";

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

  test("cleanReadme rewrites relative Markdown and HTML links with repoUrl and neutralizes when empty (#76)", () => {
    const raw = [
      "See [Architecture](docs/ARCHITECTURE.md) and [External](https://example.com) and [Anchor](#usage).",
      'Also check <a href="./docs/SPEC.md"><strong>Spec</strong></a> and <a href="https://taku.dev">Site</a>.',
    ].join("\n");

    const rewritten = cleanReadme(raw, "https://github.com/example/taku/");
    expect(rewritten).toContain(
      "[Architecture](https://github.com/example/taku/blob/HEAD/docs/ARCHITECTURE.md)",
    );
    expect(rewritten).toContain("[External](https://example.com)");
    expect(rewritten).toContain("[Anchor](#usage)");
    expect(rewritten).toContain("[Spec](https://github.com/example/taku/blob/HEAD/docs/SPEC.md)");
    expect(rewritten).toContain('<a href="https://taku.dev">Site</a>');

    const neutralized = cleanReadme(raw, "");
    expect(neutralized).toContain(
      "See Architecture and [External](https://example.com) and [Anchor](#usage).",
    );
    expect(neutralized).toContain("Also check Spec and");
    expect(neutralized).not.toContain("docs/ARCHITECTURE.md");
    expect(neutralized).not.toContain("docs/SPEC.md");
  });

  test("cleanReadme strips .git before trailing slash and handles nested-bracket Markdown links (#76 Gate 2)", () => {
    const raw = "Check [Read [Guide]](docs/guide.md#top) for details.";

    const rewritten = cleanReadme(raw, "https://github.com/dwskme/taku.git/");
    expect(rewritten).toBe(
      "Check [Read [Guide]](https://github.com/dwskme/taku/blob/HEAD/docs/guide.md#top) for details.",
    );

    const neutralized = cleanReadme(raw, "");
    expect(neutralized).toBe("Check Read [Guide] for details.");
  });
});
