import { expect, test } from "bun:test";
import { ensureNonEmptyReply, verifyPlannedToolEffects } from "./ai.ts";

test("verifyPlannedToolEffects flags missing side effects as no_op and real writes as verified_done", () => {
	const before = {
		contentPaths: new Set(["content/blog/old.md"]),
		focusSignature: "[]",
		taskIds: new Set(["t-1"]),
		decisionPaths: new Set<string>(),
	};
	const after = {
		contentPaths: new Set(["content/blog/old.md"]),
		focusSignature: '[{"text":"Ship","done":false}]',
		taskIds: new Set(["t-1"]),
		decisionPaths: new Set<string>(),
	};

	const results = verifyPlannedToolEffects(
		[
			{ name: "content_create", icon: "pen-line", summary: "draft" },
			{ name: "focus_manage", icon: "check-square", summary: "focus" },
		],
		before,
		after,
		0,
	);

	expect(results[0]?.status).toBe("no_op");
	expect(results[1]?.status).toBe("verified_done");
	expect(results[1]?.artifact_path).toBe("daily/backlog.md");
});

test("ensureNonEmptyReply synthesizes honest fallback when SSE text is empty", () => {
	expect(ensureNonEmptyReply("Hello", [], 0)).toBe("Hello");
	expect(ensureNonEmptyReply("   ", ["daily/backlog.md"], 0)).toContain("daily/backlog.md");
	expect(ensureNonEmptyReply("", [], 0)).toContain("exit code 0");
});
