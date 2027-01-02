import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listTomlPlugins, parsePluginToml, renderStarterPluginToml } from "./plugin-sdk.ts";

describe("taku-plugin.toml SDK", () => {
	test("round-trips starter manifest, validates required fields, and lists vault manifests", () => {
		const starter = renderStarterPluginToml("demo-tool", "Demo Tool");
		const parsed = parsePluginToml(starter);
		expect(parsed.id).toBe("demo-tool");
		expect(parsed.name).toBe("Demo Tool");
		expect(parsed.hints.length).toBeGreaterThan(0);
		expect(parsed.templates.length).toBe(1);
		expect(parsed.examples.length).toBe(1);

		expect(() => parsePluginToml('id = "bad"\n')).toThrow();
		expect(() => parsePluginToml("not = [valid toml")).toThrow();

		const dir = mkdtempSync(join(tmpdir(), "taku-sdk-"));
		try {
			const pluginsDir = join(dir, "plugins");
			mkdirSync(pluginsDir, { recursive: true });
			writeFileSync(join(pluginsDir, "demo-tool.toml"), starter, "utf8");
			const listed = listTomlPlugins(dir);
			expect(listed.length).toBe(1);
			expect(listed[0]?.id).toBe("demo-tool");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
