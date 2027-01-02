import { describe, expect, test } from "bun:test";
import { draftReleaseNotes, parseWorktreePorcelain } from "./github.ts";

describe("github ops helpers", () => {
	test("parses git worktree porcelain output", () => {
		const raw = [
			"worktree /repo/main",
			"HEAD abc123",
			"branch refs/heads/main",
			"",
			"worktree /repo/feat",
			"HEAD def456",
			"detached",
		].join("\n");
		const parsed = parseWorktreePorcelain(raw);
		expect(parsed.length).toBe(2);
		expect(parsed[0]).toEqual({ path: "/repo/main", head: "abc123", branch: "main" });
		expect(parsed[1]?.branch).toBe("detached");
	});

	test("groups release notes by feat/fix/other", () => {
		const md = draftReleaseNotes("v0.2.0", [
			"feat(studio): add tone presets",
			"fix(queue): clear stale jobs",
			"chore: tidy scripts",
		]);
		expect(md).toContain("# Release v0.2.0");
		expect(md).toContain("## Features\n- feat(studio): add tone presets");
		expect(md).toContain("## Fixes\n- fix(queue): clear stale jobs");
		expect(md).toContain("## Other\n- chore: tidy scripts");
	});
});
