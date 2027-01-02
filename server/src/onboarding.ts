import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface OnboardingStep {
	id: string;
	label: string;
	ok: boolean;
	detail: string;
	fallback: string;
}

export interface OnboardingStatus {
	ready: boolean;
	steps: OnboardingStep[];
}

export interface BackupSnapshotResult {
	ok: boolean;
	schema_version: 1;
	created_at: string;
	file_count: number;
	snapshot_path: string;
}

export function getOnboardingStatus(vaultPath: string, configPath: string): OnboardingStatus {
	const vaultOk = existsSync(vaultPath);
	const configOk = existsSync(configPath);
	const gitOk = Boolean(Bun.which("git"));
	const ghOk = Boolean(Bun.which("gh"));
	const ollamaOk = Boolean(Bun.which("ollama"));
	const d2Ok = Boolean(Bun.which("d2"));
	const typstOk = Boolean(Bun.which("typst"));
	const vhsOk = Boolean(Bun.which("vhs"));
	const ffmpegOk = Boolean(Bun.which("ffmpeg"));

	const steps: OnboardingStep[] = [
		{
			id: "vault",
			label: "Local Markdown vault",
			ok: vaultOk,
			detail: vaultOk ? vaultPath : `Missing: ${vaultPath}`,
			fallback: "Set TAKU_VAULT_DIR or create ~/StudioVault.",
		},
		{
			id: "config",
			label: "taku.toml config",
			ok: configOk,
			detail: configOk ? configPath : "Using built-in neutral defaults",
			fallback: "Copy taku.example.toml to taku.toml to customize [profile].",
		},
		{
			id: "git",
			label: "Git CLI",
			ok: gitOk,
			detail: gitOk ? "Available" : "Not found in PATH",
			fallback: "Install git for Radar diffs, worktrees, and launch kits.",
		},
		{
			id: "gh",
			label: "GitHub CLI (optional)",
			ok: ghOk,
			detail: ghOk ? "Available" : "Not installed",
			fallback: "Run `brew install gh && gh auth login` to enable PR/CI/Issue views.",
		},
		{
			id: "local-ai",
			label: "Local AI runtime (optional)",
			ok: ollamaOk,
			detail: ollamaOk ? "Ollama detected" : "Built-in Instant engine active (0 quota)",
			fallback: "Install Ollama, mlx-serve, or Rapid-MLX for offline drafting.",
		},
		{
			id: "media-cli",
			label: "Visual & Media CLIs (optional)",
			ok: d2Ok || typstOk || vhsOk || ffmpegOk,
			detail: `d2:${d2Ok ? "ok" : "off"} typst:${typstOk ? "ok" : "off"} vhs:${vhsOk ? "ok" : "off"} ffmpeg:${ffmpegOk ? "ok" : "off"}`,
			fallback: "Source files (.d2/.typ/.tape) still save locally even without CLIs.",
		},
	];

	return {
		ready: vaultOk && gitOk,
		steps,
	};
}

export function createVaultBackupSnapshot(vaultPath: string): BackupSnapshotResult {
	const files: Array<{ path: string; size: number; mtime_ms: number }> = [];

	const walk = (dir: string, relPrefix: string) => {
		if (!existsSync(dir)) return;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (entry.name.startsWith(".")) continue;
			const abs = join(dir, entry.name);
			const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
			if (entry.isDirectory()) {
				if (rel === "media" || rel.startsWith("media/")) continue;
				walk(abs, rel);
			} else if (entry.name.endsWith(".md") || entry.name.endsWith(".mdx") || entry.name.endsWith(".toml")) {
				const st = statSync(abs);
				files.push({ path: rel, size: st.size, mtime_ms: Math.floor(st.mtimeMs) });
			}
		}
	};

	walk(vaultPath, "");
	const createdAt = new Date().toISOString();
	const stamp = createdAt.replace(/[:.]/g, "-");
	const backupDir = join(vaultPath, ".taku", "backups");
	mkdirSync(backupDir, { recursive: true });
	const snapshotPath = join(backupDir, `snapshot-${stamp}.json`);
	writeFileSync(
		snapshotPath,
		`${JSON.stringify({ schema_version: 1, created_at: createdAt, file_count: files.length, files }, null, 2)}\n`,
		"utf8",
	);

	return {
		ok: true,
		schema_version: 1,
		created_at: createdAt,
		file_count: files.length,
		snapshot_path: snapshotPath,
	};
}
