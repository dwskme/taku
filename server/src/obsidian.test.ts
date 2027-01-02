import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFileConflict, extractWikilinks, findBacklinks } from "./obsidian.ts";

describe("obsidian sync & conflict detection", () => {
	test("extracts wikilinks, resolves backlinks, and detects external edits safely", () => {
		const links = extractWikilinks("See [[taku]] and [[taku|Taku App]] and [[adr-1#context]].");
		expect(links).toEqual(["taku", "adr-1"]);

		const dir = mkdtempSync(join(tmpdir(), "taku-obs-"));
		try {
			const contentDir = join(dir, "content", "linkedin");
			const libDir = join(dir, "library");
			mkdirSync(contentDir, { recursive: true });
			mkdirSync(libDir, { recursive: true });

			const postPath = join(contentDir, "post.md");
			writeFileSync(postPath, "---\ntitle: \"Launch Note\"\n---\n\nBuilt [[taku-engine]].\n", "utf8");
			writeFileSync(
				join(libDir, "note.md"),
				"---\ntitle: \"Research\"\n---\n\nRefs [[taku-engine|engine]].\n",
				"utf8",
			);

			const backlinks = findBacklinks(dir, "taku-engine");
			expect(backlinks.length).toBe(2);
			expect(backlinks.some((b) => b.kind === "content")).toBe(true);
			expect(backlinks.some((b) => b.kind === "library")).toBe(true);

			const now = Date.now();
			utimesSync(postPath, new Date(now + 10_000), new Date(now + 10_000));
			const res = checkFileConflict(dir, "content/linkedin/post.md", now);
			expect(res.conflict).toBe(true);
			expect(res.disk_preview).toContain("Built [[taku-engine]]");

			const clean = checkFileConflict(dir, "content/linkedin/post.md", now + 20_000);
			expect(clean.conflict).toBe(false);

			expect(() => checkFileConflict(dir, "../secret.txt", now)).toThrow();
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
