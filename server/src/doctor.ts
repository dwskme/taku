import type { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { listProjects } from "./vault.ts";

export interface DoctorCheck {
	id: string;
	label: string;
	status: "ok" | "warn" | "error";
	detail: string;
}

export interface DoctorReport {
	ok: boolean;
	checks: DoctorCheck[];
	summary: string;
}

const REQUIRED_DIRS = ["projects", "content", "library", "decisions"] as const;

export function runVaultDoctor(vaultPath: string, db: Database): DoctorReport {
	const checks: DoctorCheck[] = [];

	const vaultExists = existsSync(vaultPath);
	checks.push({
		id: "vault-root",
		label: "Vault root directory",
		status: vaultExists ? "ok" : "error",
		detail: vaultExists ? vaultPath : `Missing vault root: ${vaultPath}`,
	});

	for (const dir of REQUIRED_DIRS) {
		const full = join(vaultPath, dir);
		checks.push({
			id: `dir-${dir}`,
			label: `Directory: ${dir}/`,
			status: existsSync(full) ? "ok" : "warn",
			detail: existsSync(full) ? "Present" : `Not created yet (${dir}/)`,
		});
	}

	const projects = vaultExists ? listProjects(vaultPath) : [];
	const seenTitles = new Map<string, string[]>();
	for (const p of projects) {
		const key = p.title.trim().toLowerCase();
		if (!key) continue;
		const list = seenTitles.get(key) ?? [];
		list.push(p.slug);
		seenTitles.set(key, list);
	}
	const duplicates = [...seenTitles.entries()].filter(([, slugs]) => slugs.length > 1);
	checks.push({
		id: "project-duplicates",
		label: "Duplicate project titles",
		status: duplicates.length === 0 ? "ok" : "warn",
		detail:
			duplicates.length === 0
				? `All ${projects.length} project title(s) unique`
				: `${duplicates.length} duplicate group(s): ${duplicates.map(([t, s]) => `${t} (${s.join(", ")})`).join("; ")}`,
	});

	let indexedCount = 0;
	try {
		const row = db.query("SELECT COUNT(*) as cnt FROM records;").get() as { cnt: number } | null;
		indexedCount = row?.cnt ?? 0;
		checks.push({
			id: "sqlite-fts5",
			label: "SQLite FTS5 index",
			status: "ok",
			detail: `${indexedCount} record(s) indexed`,
		});
	} catch (err) {
		checks.push({
			id: "sqlite-fts5",
			label: "SQLite FTS5 index",
			status: "error",
			detail: err instanceof Error ? err.message : "Database query failed",
		});
	}

	const errors = checks.filter((c) => c.status === "error").length;
	const warns = checks.filter((c) => c.status === "warn").length;
	return {
		ok: errors === 0,
		checks,
		summary:
			errors > 0
				? `${errors} error(s), ${warns} warning(s)`
				: warns > 0
					? `Healthy with ${warns} warning(s)`
					: "All checks passed",
	};
}
