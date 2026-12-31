import { expect, test } from "bun:test";
import {
	cancelQueueJob,
	enqueueQueueJob,
	failQueueJob,
	finishQueueJob,
	listQueue,
	markAwaitingCallback,
	registerJobCancel,
	startQueueJob,
	timeoutQueueJob,
} from "./queue.ts";

test("queue lifecycle transitions cover verified_done, failed, canceled, timed_out", () => {
	const j1 = enqueueQueueJob({ kind: "ai", title: "queued job" });
	expect(j1.status).toBe("queued");
	expect(j1.request_id.startsWith("req-")).toBe(true);

	markAwaitingCallback(j1.id, "waiting");
	expect(listQueue().items.find((i) => i.id === j1.id)?.status).toBe("awaiting_callback");

	const done = finishQueueJob(j1.id, "saved", { artifact_path: "content/blog/a.md", exit_code: 0 });
	expect(done?.status).toBe("verified_done");
	expect(done?.artifact_path).toBe("content/blog/a.md");
	expect(typeof done?.duration_ms).toBe("number");

	const j2 = startQueueJob({ kind: "cli", title: "fail job" });
	const failed = failQueueJob(j2.id, "boom", { exit_code: 2 });
	expect(failed?.status).toBe("failed");
	expect(failed?.exit_code).toBe(2);

	let canceledFlag = false;
	const j3 = startQueueJob({ kind: "ai", title: "cancel job" });
	registerJobCancel(j3.id, () => {
		canceledFlag = true;
	});
	const canceled = cancelQueueJob(j3.id);
	expect(canceled?.status).toBe("canceled");
	expect(canceledFlag).toBe(true);

	const j4 = startQueueJob({ kind: "sync", title: "timeout job" });
	const timedOut = timeoutQueueJob(j4.id);
	expect(timedOut?.status).toBe("timed_out");
});
