import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildMcp2CliCommands, runCslPolicyAudit } from "./mcp-guard.ts";

describe("mcp2cli & csl-core policy guard", () => {
	test("builds lazy mcp2cli commands including vault plugins", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-guard-"));
		try {
			const pluginsDir = join(dir, "plugins");
			mkdirSync(pluginsDir, { recursive: true });
			writeFileSync(
				join(pluginsDir, "demo.toml"),
				'id = "demo"\nname = "Demo"\nversion = "0.1.0"\ncommand = "npx"\nargs = ["-y", "demo-mcp"]\n',
				"utf8",
			);
			const report = buildMcp2CliCommands(dir);
			expect(report.commands.some((c) => c.id === "taku-mcp")).toBe(true);
			expect(report.commands.some((c) => c.id === "plugin-demo")).toBe(true);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("flags plaintext API key patterns in config files", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-csl-"));
		try {
			const cleanCfg = join(dir, "clean.toml");
			writeFileSync(cleanCfg, '[studio]\nname = "Taku"\n', "utf8");
			const okAudit = runCslPolicyAudit(dir, cleanCfg);
			expect(okAudit.ok).toBe(true);

			const leakedCfg = join(dir, "leaked.toml");
			writeFileSync(leakedCfg, 'api_key = "sk-1234567890abcdefghijklmnop"\n', "utf8");
			const failAudit = runCslPolicyAudit(dir, leakedCfg);
			expect(failAudit.ok).toBe(false);
			expect(failAudit.checks.find((c) => c.id === "plaintext-secrets")?.status).toBe("fail");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
