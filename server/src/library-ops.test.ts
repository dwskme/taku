import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReadyDb } from "./db.ts";
import {
	hybridSearchLibrary,
	ingestPlainTextToLibrary,
	summarizeGraphStats,
} from "./library-ops.ts";

describe("library ops", () => {
	test("ingests plain text, searches via FTS5, and summarizes graph stats", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-libops-"));
		const db = openReadyDb(join(dir, "index.db"));
		try {
			const note = ingestPlainTextToLibrary(dir, db, {
				title: "Local First Notes",
				source_url: "https://example.com/article",
				text: "SQLite FTS5 powers instant local search.",
				tags: ["search", "local"],
			});
			expect(note.slug).toBe("local-first-notes");

			const search = hybridSearchLibrary(db, "SQLite");
			expect(search.hits.length).toBeGreaterThan(0);

			const stats = summarizeGraphStats(dir);
			expect(stats.nodes).toBeGreaterThanOrEqual(1);
		} finally {
			db.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
