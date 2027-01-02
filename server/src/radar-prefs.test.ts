import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	addIgnoredRepos,
	annotateDiscoveredRepos,
	loadIgnoredRepos,
	removeIgnoredRepo,
} from "./radar-prefs.ts";

describe("radar ignore & duplicate annotation", () => {
	test("persists ignored repos and annotates imported/duplicate/ignored candidates", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-radar-prefs-"));
		try {
			expect(loadIgnoredRepos(dir)).toEqual([]);
			addIgnoredRepos(dir, ["Junk-Repo", "junk-repo", "scratch"]);
			expect(loadIgnoredRepos(dir)).toEqual(["junk-repo", "scratch"]);

			removeIgnoredRepo(dir, "scratch");
			expect(loadIgnoredRepos(dir)).toEqual(["junk-repo"]);

			const existing = [
				{
					slug: "taku",
					title: "Taku",
					status: "active",
					updated: "2027-01-01",
					summary: "",
					repo_path: "/dev/taku",
					repo_url: "",
					tech: [],
					latest_tag: "",
					body: "",
				},
			];
			const discovered = [
				{
					slug: "taku",
					title: "Taku",
					repo_path: "/dev/taku",
					summary: "",
					tech: [],
					latest_tag: "",
					recent_commits: [],
				},
				{
					slug: "taku-copy",
					title: "Taku",
					repo_path: "/dev/taku-copy",
					summary: "",
					tech: [],
					latest_tag: "",
					recent_commits: [],
				},
				{
					slug: "junk-repo",
					title: "Junk Repo",
					repo_path: "/dev/junk",
					summary: "",
					tech: [],
					latest_tag: "",
					recent_commits: [],
				},
				{
					slug: "brand-new",
					title: "Brand New",
					repo_path: "/dev/brand-new",
					summary: "",
					tech: [],
					latest_tag: "",
					recent_commits: [],
				},
			];

			const annotated = annotateDiscoveredRepos(discovered, existing, loadIgnoredRepos(dir));
			expect(annotated[0]?.already_imported).toBe(true);
			expect(annotated[1]?.duplicate_of).toBe("taku");
			expect(annotated[2]?.ignored).toBe(true);
			expect(annotated[3]?.already_imported).toBe(false);
			expect(annotated[3]?.duplicate_of).toBeUndefined();
			expect(annotated[3]?.ignored).toBe(false);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
