import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReadyDb } from "./db.ts";
import { classifyTaskBranch, runTaskDecisionTree } from "./task-runner.ts";
import { createTask, listTasks } from "./tasks.ts";

describe("task decision-tree runner", () => {
	test("classifies branches deterministically at 0 tokens", () => {
		expect(classifyTaskBranch("Write launch post for Taku")).toBe("draft");
		expect(classifyTaskBranch("Record ADR for SQLite FTS5")).toBe("adr");
		expect(classifyTaskBranch("Publish v0.9.0-beta release")).toBe("release");
		expect(classifyTaskBranch("Clean up sidebar icons")).toBe("general");
	});

	test("runs safe local step, pauses for human gate, and completes on decision", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-tree-"));
		const db = openReadyDb(join(dir, "index.db"));
		try {
			const draftTask = createTask(dir, {
				title: "Draft LinkedIn launch post",
				status: "todo",
				project: "taku",
			});

			const first = runTaskDecisionTree(dir, db, draftTask.id);
			expect(first.branch).toBe("draft");
			expect(first.status).toBe("awaiting_human");
			expect(first.artifact_path).toContain("content/linkedin/");
			expect(first.token_estimate).toBe(0);
			expect(listTasks(dir).find((t) => t.id === draftTask.id)?.status).toBe("in_progress");

			const approved = runTaskDecisionTree(dir, db, draftTask.id, { decision: "approve" });
			expect(approved.status).toBe("completed");

			const doneRes = runTaskDecisionTree(dir, db, draftTask.id, { decision: "mark_done" });
			expect(doneRes.status).toBe("completed");
			expect(listTasks(dir).find((t) => t.id === draftTask.id)?.status).toBe("done");
		} finally {
			db.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
