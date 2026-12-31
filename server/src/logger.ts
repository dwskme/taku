import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { emitEvent } from "./events.ts";
import type { LogEntry, LogLevel } from "./types.ts";

const MAX_LOG_LINES = 2000;
const TRIM_THRESHOLD = 2200;

export function logFilePath(vaultPath: string): string {
	return join(vaultPath, ".taku", "taku.log.jsonl");
}

export function logEvent(
	vaultPath: string,
	entry: Omit<LogEntry, "ts"> & { ts?: string },
): LogEntry {
	const record: LogEntry = {
		ts: entry.ts ?? new Date().toISOString(),
		level: entry.level,
		source: entry.source,
		task: entry.task,
		msg: entry.msg,
		...(entry.error ? { error: entry.error } : {}),
		...(entry.meta ? { meta: entry.meta } : {}),
	};

	try {
		const path = logFilePath(vaultPath);
		mkdirSync(dirname(path), { recursive: true });
		appendFileSync(path, `${JSON.stringify(record)}\n`, "utf8");

		// Auto-trim to last 2,000 lines when exceeding threshold.
		const raw = readFileSync(path, "utf8");
		const lines = raw.split("\n").filter(Boolean);
		if (lines.length > TRIM_THRESHOLD) {
			const trimmed = lines.slice(-MAX_LOG_LINES);
			writeFileSync(path, `${trimmed.join("\n")}\n`, "utf8");
		}
	} catch {
		// Never crash request handling on log write failure.
	}

	if (record.level === "error" || record.level === "warn") {
		emitEvent("log.created", {
			level: record.level,
			source: record.source,
			task: record.task,
			msg: record.msg,
		});
	}

	return record;
}

export function readLogs(
	vaultPath: string,
	opts: {
		levels?: string[];
		source?: string;
		q?: string;
		limit?: number;
	} = {},
): {
	entries: LogEntry[];
	total: number;
	error_count: number;
	warn_count: number;
} {
	const path = logFilePath(vaultPath);
	if (!existsSync(path)) {
		return { entries: [], total: 0, error_count: 0, warn_count: 0 };
	}

	const raw = readFileSync(path, "utf8");
	const all: LogEntry[] = [];
	let errorCount = 0;
	let warnCount = 0;

	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		try {
			const parsed = JSON.parse(trimmed) as LogEntry;
			if (!parsed || typeof parsed.msg !== "string") continue;
			if (parsed.level === "error") errorCount += 1;
			if (parsed.level === "warn") warnCount += 1;
			all.push(parsed);
		} catch {
			// Skip malformed lines.
		}
	}

	const levelSet =
		opts.levels && opts.levels.length > 0
			? new Set(opts.levels.map((l) => l.trim().toLowerCase() as LogLevel).filter(Boolean))
			: null;
	const sourceFilter = opts.source?.trim().toLowerCase() || "";
	const qFilter = opts.q?.trim().toLowerCase() || "";
	const limit = Math.min(Math.max(Number(opts.limit) || 100, 1), 500);

	const filtered = all
		.filter((entry) => {
			if (levelSet && !levelSet.has(entry.level)) return false;
			if (sourceFilter && entry.source.toLowerCase() !== sourceFilter) return false;
			if (qFilter) {
				const hay = `${entry.source} ${entry.task} ${entry.msg} ${entry.error ?? ""}`.toLowerCase();
				if (!hay.includes(qFilter)) return false;
			}
			return true;
		})
		.reverse()
		.slice(0, limit);

	return {
		entries: filtered,
		total: all.length,
		error_count: errorCount,
		warn_count: warnCount,
	};
}

export function clearLogs(vaultPath: string): { ok: true } {
	const path = logFilePath(vaultPath);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, "", "utf8");
	emitEvent("log.created", { level: "info", source: "logs", task: "clear", msg: "Cleared logs" });
	return { ok: true };
}
