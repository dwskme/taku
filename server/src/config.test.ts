import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	defaultTomlSettings,
	resolveConfig,
	resolveEffectiveProfile,
} from "./config.ts";

test("defaultTomlSettings contains zero hardcoded personal identity", () => {
	const serialized = JSON.stringify(defaultTomlSettings());
	expect(serialized).not.toContain("Samir");
	expect(serialized).not.toContain("dwskme");
	expect(serialized).not.toContain("samirkc.dev");
});

test("TAKU_VAULT_DIR isolates vaultPath and dbPath", () => {
	const prevVaultDir = process.env.TAKU_VAULT_DIR;
	const prevVaultPath = process.env.TAKU_VAULT_PATH;
	const prevDbPath = process.env.TAKU_DB_PATH;
	const sandboxDir = mkdtempSync(join(tmpdir(), "taku-sandbox-test-"));

	try {
		process.env.TAKU_VAULT_DIR = sandboxDir;
		delete process.env.TAKU_VAULT_PATH;
		delete process.env.TAKU_DB_PATH;

		const cfg = resolveConfig();
		expect(cfg.vaultPath).toBe(sandboxDir);
		expect(cfg.dbPath).toBe(join(sandboxDir, ".taku", "index.db"));
	} finally {
		if (prevVaultDir === undefined) delete process.env.TAKU_VAULT_DIR;
		else process.env.TAKU_VAULT_DIR = prevVaultDir;
		if (prevVaultPath === undefined) delete process.env.TAKU_VAULT_PATH;
		else process.env.TAKU_VAULT_PATH = prevVaultPath;
		if (prevDbPath === undefined) delete process.env.TAKU_DB_PATH;
		else process.env.TAKU_DB_PATH = prevDbPath;
		rmSync(sandboxDir, { recursive: true, force: true });
	}
});

test("resolveEffectiveProfile merges default, persona, and taku.project.toml", () => {
	const repoDir = mkdtempSync(join(tmpdir(), "taku-proj-override-"));
	try {
		writeFileSync(
			join(repoDir, "taku.project.toml"),
			`persona = "oss"\n[profile]\nblog_domain = "project.example.dev"\n`,
			"utf8",
		);
		const settings = defaultTomlSettings();
		settings.profiles = [
			{
				id: "oss",
				name: "OSS Maintainer",
				headline: "Local-first tools",
				initials: "OM",
				handle: "@ossdev",
				reddit_user: "u/ossdev",
				subreddit: "r/selfhosted",
				blog_domain: "oss.example.dev",
			},
		];

		const resolved = resolveEffectiveProfile(settings, { repoPath: repoDir });
		expect(resolved.project_override).toBe(true);
		expect(resolved.profile.id).toBe("oss");
		expect(resolved.profile.name).toBe("OSS Maintainer");
		expect(resolved.profile.blog_domain).toBe("project.example.dev");
		expect(resolved.personas.length).toBe(2);
	} finally {
		rmSync(repoDir, { recursive: true, force: true });
	}
});
