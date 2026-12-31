import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderVisual } from "./labs.ts";

test("renderVisual saves source and returns structured status/note on invalid CLI source", () => {
	const dir = mkdtempSync(join(tmpdir(), "taku-labs-test-"));
	try {
		const res = renderVisual(dir, {
			tool: "d2",
			project: "qa-test",
			name: "broken-diagram",
			source: "a: {\n  shape: rectangle",
		});
		expect(res.source_path).toBe("media/qa-test/broken-diagram.d2");
		expect(["rendered", "saved_source_only"]).toContain(res.status);
		if (res.status === "saved_source_only" && typeof res.exit_code === "number") {
			expect(res.exit_code).not.toBe(0);
			expect(Boolean(res.stderr)).toBe(true);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
