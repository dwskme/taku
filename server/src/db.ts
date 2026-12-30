import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import matter from "gray-matter";
import type { ApprovalItem, JobRun, SearchHit, VaultRecord } from "./types.ts";
import { validateSlug } from "./vault.ts";

export function initSchema(db: Database): void {
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA busy_timeout = 5000;");

	db.exec(`
		CREATE TABLE IF NOT EXISTS records (
			id TEXT PRIMARY KEY,
			kind TEXT NOT NULL,
			path TEXT UNIQUE NOT NULL,
			title TEXT NOT NULL,
			platform TEXT,
			status TEXT,
			frontmatter_json TEXT NOT NULL,
			body TEXT NOT NULL,
			updated_at TEXT NOT NULL
		);
	`);

	db.exec(`
		CREATE VIRTUAL TABLE IF NOT EXISTS records_fts USING fts5(
			title, body, content='records', content_rowid='rowid'
		);
	`);

	db.exec(`
		CREATE TRIGGER IF NOT EXISTS records_ai AFTER INSERT ON records BEGIN
			INSERT INTO records_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
		END;
	`);

	db.exec(`
		CREATE TRIGGER IF NOT EXISTS records_ad AFTER DELETE ON records BEGIN
			INSERT INTO records_fts(records_fts, rowid, title, body) VALUES('delete', old.rowid, old.title, old.body);
		END;
	`);

	db.exec(`
		CREATE TRIGGER IF NOT EXISTS records_au AFTER UPDATE ON records BEGIN
			INSERT INTO records_fts(records_fts, rowid, title, body) VALUES('delete', old.rowid, old.title, old.body);
			INSERT INTO records_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
		END;
	`);

	db.exec(`
		CREATE TABLE IF NOT EXISTS pending_approvals (
			id TEXT PRIMARY KEY,
			action TEXT NOT NULL,
			target_path TEXT NOT NULL,
			payload_json TEXT NOT NULL,
			requested_by TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'pending',
			created_at TEXT NOT NULL,
			resolved_at TEXT
		);
	`);

	db.exec(`
		CREATE TABLE IF NOT EXISTS job_runs (
			id TEXT PRIMARY KEY,
			job_name TEXT NOT NULL,
			status TEXT NOT NULL,
			log_tail TEXT,
			started_at TEXT NOT NULL,
			finished_at TEXT
		);
	`);
}

export function openReadyDb(dbPath: string): Database {
	const parent = dirname(dbPath);
	if (parent) {
		mkdirSync(parent, { recursive: true });
	}
	const db = new Database(dbPath, { create: true });
	initSchema(db);
	return db;
}

export function upsertRecord(db: Database, rec: VaultRecord): void {
	db.query(
		`INSERT INTO records (id, kind, path, title, platform, status, frontmatter_json, body, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			kind = excluded.kind,
			path = excluded.path,
			title = excluded.title,
			platform = excluded.platform,
			status = excluded.status,
			frontmatter_json = excluded.frontmatter_json,
			body = excluded.body,
			updated_at = excluded.updated_at;`,
	).run(
		rec.id,
		rec.kind,
		rec.path,
		rec.title,
		rec.platform,
		rec.status,
		rec.frontmatter_json,
		rec.body,
		rec.updated_at,
	);
}

export function deleteRecordByPath(db: Database, relPath: string): void {
	db.query("DELETE FROM records WHERE path = ?;").run(relPath);
}

function makeSnippet(body: string): string {
	const clean = body.trim();
	if (clean.length <= 160) return clean;
	return `${clean.slice(0, 160)}...`;
}

export function searchRecords(db: Database, query: string, limit = 20): SearchHit[] {
	const q = query.trim();
	if (!q) return [];

	const runSearch = (ftsQuery: string): SearchHit[] => {
		const rows = db
			.query(
				`SELECT r.id, r.kind, r.path, r.title, COALESCE(r.status, '') as status, r.body, bm25(records_fts) as rank
				FROM records_fts
				JOIN records r ON r.rowid = records_fts.rowid
				WHERE records_fts MATCH ?
				ORDER BY bm25(records_fts)
				LIMIT ?;`,
			)
			.all(ftsQuery, limit) as Array<{
			id: string;
			kind: string;
			path: string;
			title: string;
			status: string;
			body: string;
			rank: number;
		}>;

		return rows.map((row) => ({
			id: row.id,
			kind: row.kind,
			path: row.path,
			title: row.title,
			status: row.status,
			snippet: makeSnippet(row.body),
			rank: row.rank,
		}));
	};

	try {
		return runSearch(q);
	} catch {
		// Fall back to quoted literal tokens if the user entered FTS5 special characters.
		const escaped = q
			.split(/\s+/)
			.filter(Boolean)
			.map((tok) => `"${tok.replace(/"/g, '""')}"`)
			.join(" ");
		if (!escaped) return [];
		try {
			return runSearch(escaped);
		} catch {
			return [];
		}
	}
}

export function countPendingApprovals(db: Database): number {
	const row = db
		.query("SELECT COUNT(*) as cnt FROM pending_approvals WHERE status = 'pending';")
		.get() as { cnt: number } | null;
	return row && row.cnt > 0 ? row.cnt : 0;
}

export function enqueueApproval(
	db: Database,
	action: string,
	targetPath: string,
	payloadJson: string,
	requestedBy: string,
): ApprovalItem {
	const row = db.query("SELECT COUNT(*) as cnt FROM pending_approvals;").get() as {
		cnt: number;
	} | null;
	const nextNum = (row?.cnt ?? 0) + 1;
	const id = `apr-${nextNum}`;

	db.query(
		`INSERT INTO pending_approvals (id, action, target_path, payload_json, requested_by, status, created_at)
		VALUES (?, ?, ?, ?, ?, 'pending', datetime('now'));`,
	).run(id, action, targetPath, payloadJson, requestedBy);

	return (
		getApproval(db, id) ?? {
			id,
			action,
			target_path: targetPath,
			payload_json: payloadJson,
			requested_by: requestedBy,
			status: "pending",
			created_at: "",
			resolved_at: "",
		}
	);
}

export function listApprovals(db: Database): ApprovalItem[] {
	return db
		.query(
			`SELECT id, action, target_path, payload_json, requested_by, status, created_at, COALESCE(resolved_at, '') as resolved_at
			FROM pending_approvals
			ORDER BY rowid DESC;`,
		)
		.all() as ApprovalItem[];
}

export function getApproval(db: Database, id: string): ApprovalItem | null {
	return (
		(db
			.query(
				`SELECT id, action, target_path, payload_json, requested_by, status, created_at, COALESCE(resolved_at, '') as resolved_at
				FROM pending_approvals WHERE id = ?;`,
			)
			.get(id) as ApprovalItem | null) ?? null
	);
}

function extractSlugFromRelPath(relPath: string): string {
	const parts = relPath.split("/").filter(Boolean);
	if (parts.length === 0) throw new Error("Invalid target path");
	const leaf = parts[parts.length - 1];
	const stem = leaf.endsWith(".mdx")
		? leaf.slice(0, -4)
		: leaf.endsWith(".md")
			? leaf.slice(0, -3)
			: leaf;
	validateSlug(stem);
	return stem;
}

function executePublishSite(vaultPath: string, siteRoot: string, targetPath: string): void {
	if (targetPath.includes("..")) {
		throw new Error("Path traversal not allowed");
	}
	const srcPath = join(vaultPath, targetPath);
	const raw = readFileSync(srcPath, "utf8");
	const parsed = matter(raw);
	const title = typeof parsed.data.title === "string" ? parsed.data.title.trim() : "";
	const body = parsed.content.trim();
	if (!title || !body) {
		throw new Error("Content must have both frontmatter title and body before publishing");
	}
	const slug = extractSlugFromRelPath(targetPath);
	const sub = targetPath.startsWith("projects/")
		? "src/content/projects"
		: "src/content/articles";
	const destDir = join(siteRoot, sub);
	mkdirSync(destDir, { recursive: true });
	writeFileSync(join(destDir, `${slug}.mdx`), raw, "utf8");
}

export function approveItem(
	db: Database,
	vaultPath: string,
	siteRoot: string,
	id: string,
): ApprovalItem {
	const item = getApproval(db, id);
	if (!item) {
		const err = new Error(`Approval not found: ${id}`);
		(err as Error & { status?: number }).status = 404;
		throw err;
	}
	if (item.action === "publish_site" && item.status === "pending") {
		executePublishSite(vaultPath, siteRoot, item.target_path);
	}
	db.query(
		"UPDATE pending_approvals SET status = 'approved', resolved_at = datetime('now') WHERE id = ?;",
	).run(id);
	const updated = getApproval(db, id);
	if (!updated) throw new Error(`Approval disappeared: ${id}`);
	return updated;
}

export function rejectItem(db: Database, id: string): ApprovalItem {
	const item = getApproval(db, id);
	if (!item) {
		const err = new Error(`Approval not found: ${id}`);
		(err as Error & { status?: number }).status = 404;
		throw err;
	}
	db.query(
		"UPDATE pending_approvals SET status = 'rejected', resolved_at = datetime('now') WHERE id = ?;",
	).run(id);
	const updated = getApproval(db, id);
	if (!updated) throw new Error(`Approval disappeared: ${id}`);
	return updated;
}

export function recordHookJob(db: Database, name: string): JobRun {
	validateSlug(name);
	const row = db.query("SELECT COUNT(*) as cnt FROM job_runs;").get() as { cnt: number } | null;
	const nextNum = (row?.cnt ?? 0) + 1;
	const id = `job-${nextNum}`;
	const logTail = `webhook hook '${name}' triggered`;

	db.query(
		`INSERT INTO job_runs (id, job_name, status, log_tail, started_at, finished_at)
		VALUES (?, ?, 'ok', ?, datetime('now'), datetime('now'));`,
	).run(id, name, logTail);

	const job = db
		.query(
			`SELECT id, job_name, status, COALESCE(log_tail, '') as log_tail, started_at, COALESCE(finished_at, '') as finished_at
			FROM job_runs WHERE id = ?;`,
		)
		.get(id) as JobRun | null;

	return (
		job ?? {
			id,
			job_name: name,
			status: "ok",
			log_tail: logTail,
			started_at: "",
			finished_at: "",
		}
	);
}

export function listJobRuns(db: Database): JobRun[] {
	return db
		.query(
			`SELECT id, job_name, status, COALESCE(log_tail, '') as log_tail, started_at, COALESCE(finished_at, '') as finished_at
			FROM job_runs
			ORDER BY rowid DESC
			LIMIT 25;`,
		)
		.all() as JobRun[];
}
