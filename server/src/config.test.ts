import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	defaultTomlSettings,
	refreshRuntimeConfig,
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

test("resolveConfig(override) and refreshRuntimeConfig mutate devRoots in place while keeping core bindings immutable (#71)", () => {
	const dir = mkdtempSync(join(tmpdir(), "taku-refresh-cfg-"));
	const cfgPath = join(dir, "taku.toml");
	const prevDevRoots = process.env.TAKU_DEV_ROOTS;
	const prevVaultDir = process.env.TAKU_VAULT_DIR;
	const prevPort = process.env.TAKU_PORT;

	try {
		delete process.env.TAKU_DEV_ROOTS;
		delete process.env.TAKU_VAULT_DIR;
		delete process.env.TAKU_PORT;

		writeFileSync(
			cfgPath,
			[
				"[studio]",
				'host = "127.0.0.1"',
				"port = 4199",
				`vault_path = "${join(dir, "vault-initial")}"`,
				`index_db_path = "${join(dir, "index-initial.db")}"`,
				"",
				"[radar]",
				`dev_roots = ["${join(dir, "roots-a")}"]`,
				'ignore_dirs = ["node_modules"]',
				"",
			].join("\n"),
			"utf8",
		);

		const runtime = resolveConfig(cfgPath);
		expect(runtime.configPath).toBe(cfgPath);
		expect(runtime.devRoots).toEqual([join(dir, "roots-a")]);
		const initialVaultPath = runtime.vaultPath;
		const initialDbPath = runtime.dbPath;
		const initialHost = runtime.host;
		const initialPort = runtime.port;

		// Update taku.toml with new dev_roots AND attempts to change port/vault_path/index_db_path/host
		writeFileSync(
			cfgPath,
			[
				"[studio]",
				'host = "0.0.0.0"',
				"port = 5555",
				`vault_path = "${join(dir, "vault-changed")}"`,
				`index_db_path = "${join(dir, "index-changed.db")}"`,
				"",
				"[radar]",
				`dev_roots = ["${join(dir, "roots-b")}", "${join(dir, "roots-c")}"]`,
				'ignore_dirs = ["node_modules", "dist"]',
				"",
			].join("\n"),
			"utf8",
		);

		const sameRef = refreshRuntimeConfig(runtime);
		expect(sameRef).toBe(runtime);
		expect(runtime.devRoots).toEqual([join(dir, "roots-b"), join(dir, "roots-c")]);
		expect(runtime.ignoreDirs).toEqual(["node_modules", "dist"]);
		// Core server bindings must remain immutable
		expect(runtime.configPath).toBe(cfgPath);
		expect(runtime.vaultPath).toBe(initialVaultPath);
		expect(runtime.dbPath).toBe(initialDbPath);
		expect(runtime.host).toBe(initialHost);
		expect(runtime.port).toBe(initialPort);
	} finally {
		if (prevDevRoots === undefined) delete process.env.TAKU_DEV_ROOTS;
		else process.env.TAKU_DEV_ROOTS = prevDevRoots;
		if (prevVaultDir === undefined) delete process.env.TAKU_VAULT_DIR;
		else process.env.TAKU_VAULT_DIR = prevVaultDir;
		if (prevPort === undefined) delete process.env.TAKU_PORT;
		else process.env.TAKU_PORT = prevPort;
		rmSync(dir, { recursive: true, force: true });
	}
});
