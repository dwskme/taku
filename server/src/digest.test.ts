import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildWeeklyDigest } from "./projects.ts";
import { createTask } from "./tasks.ts";
import { ensureVaultDirs } from "./vault.ts";

test("buildWeeklyDigest supports days clamping, project filtering, and explicit truncation fields", () => {
	const dir = mkdtempSync(join(tmpdir(), "taku-digest-test-"));
	try {
		ensureVaultDirs(dir);
		createTask(dir, { title: "Ship alpha", status: "done", project: "alpha" });
		createTask(dir, { title: "Ship beta", status: "done", project: "beta" });

		const all = buildWeeklyDigest(dir, { days: 14, showAll: true });
		expect(all.days).toBe(14);
		expect(all.done_tasks.length).toBe(2);
		expect(all.truncated_commits).toBe(0);

		const scoped = buildWeeklyDigest(dir, { days: 999, project: "alpha" });
		expect(scoped.days).toBe(90);
		expect(scoped.done_tasks.length).toBe(1);
		expect(scoped.done_tasks[0]?.project).toBe("alpha");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
