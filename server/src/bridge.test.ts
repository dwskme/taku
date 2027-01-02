import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PUBLISHER_ADAPTERS, queueBridgePublish } from "./bridge.ts";
import { openReadyDb } from "./db.ts";

describe("universal bridge adapters", () => {
	test("validates adapter and always queues external writes in pending_approvals", () => {
		expect(PUBLISHER_ADAPTERS.every((a) => a.requires_approval)).toBe(true);
		const dir = mkdtempSync(join(tmpdir(), "taku-bridge-"));
		const db = openReadyDb(join(dir, "index.db"));
		try {
			const item = queueBridgePublish(db, {
				adapter_id: "generic-webhook",
				target: "https://example.com/hook",
				title: "Ship Log",
				body: "Hello world",
			});
			expect(item.action).toBe("bridge.generic-webhook");
			expect(item.status).toBe("pending");

			expect(() =>
				queueBridgePublish(db, {
					adapter_id: "unknown-saas",
					target: "x",
					title: "Test",
					body: "",
				}),
			).toThrow();
		} finally {
			db.close();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
