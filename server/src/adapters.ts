import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countPendingApprovals } from "./db.ts";
import type {
	DailyBrief,
	FocusItem,
	FocusUpdateRequest,
	KirokuItem,
	KirokuStatus,
	TakuConfig,
} from "./types.ts";
import { BadRequestError } from "./vault.ts";

export function readKirokuStatus(kirokuDbPath: string): KirokuStatus {
	if (!kirokuDbPath || !existsSync(kirokuDbPath)) {
		return { available: false, items: [] };
	}
	let db: Database | null = null;
	try {
		db = new Database(kirokuDbPath, { readonly: true });
		const rows = db
			.query(
				`SELECT title, COALESCE(type, '') as media_type, COALESCE(status, '') as status, COALESCE(CAST(current_season AS TEXT), '') as progress
				FROM media
				WHERE deleted_at IS NULL AND lower(status) IN ('watching', 'reading')
				ORDER BY updated_at DESC
				LIMIT 8;`,
			)
			.all() as KirokuItem[];
		return { available: true, items: rows };
	} catch {
		return { available: false, items: [] };
	} finally {
		try {
			db?.close();
		} catch {}
	}
}

function parseFocusLine(trimmed: string): FocusItem | null {
	if (trimmed.startsWith("- [x] ") || trimmed.startsWith("- [X] ")) {
		const text = trimmed.slice(6).trim();
		return text ? { text, done: true } : null;
	}
	if (trimmed.startsWith("- [ ] ")) {
		const text = trimmed.slice(6).trim();
		return text ? { text, done: false } : null;
	}
	if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
		const text = trimmed.slice(2).trim();
		return text ? { text, done: false } : null;
	}
	return null;
}

function readDailyBacklogItems(vaultPath: string): [string[], FocusItem[]] {
	const path = join(vaultPath, "daily", "backlog.md");
	if (!existsSync(path)) return [[], []];
	let raw = "";
	try {
		raw = readFileSync(path, "utf8");
	} catch {
		return [[], []];
	}
	const texts: string[] = [];
	const items: FocusItem[] = [];
	for (const line of raw.split(/\r?\n/)) {
		const parsed = parseFocusLine(line.trim());
		if (parsed) {
			texts.push(parsed.text);
			items.push(parsed);
		}
	}
	return [texts, items];
}

function readAppleReminders(): string[] {
	try {
		const proc = Bun.spawnSync(
			[
				"osascript",
				"-e",
				'tell application "Reminders" to get name of (reminders whose completed is false)',
			],
			{
				stdout: "pipe",
				stderr: "pipe",
				timeout: 2_000,
			},
		);
		if (proc.exitCode !== 0) return [];
		const trimmed = new TextDecoder().decode(proc.stdout).trim();
		if (!trimmed) return [];
		return trimmed
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean)
			.slice(0, 10);
	} catch {
		return [];
	}
}

export function readDailyBrief(config: TakuConfig, db: Database): DailyBrief {
	const [backlog, backlogItems] = readDailyBacklogItems(config.vaultPath);
	const reminders = config.enableReminders ? readAppleReminders() : [];
	const kiroku = config.kirokuEnabled
		? readKirokuStatus(config.kirokuDbPath)
		: { available: false, items: [] };
	const pending = countPendingApprovals(db);
	const dateRow = db.query("SELECT date('now') as today;").get() as { today: string } | null;

	return {
		date: dateRow?.today || new Date().toISOString().slice(0, 10),
		backlog,
		backlog_items: backlogItems,
		reminders,
		kiroku_count: kiroku.items.length,
		pending_approvals: pending,
	};
}

export function updateDailyFocus(
	config: TakuConfig,
	db: Database,
	req: FocusUpdateRequest,
): DailyBrief {
	const targetText = (req.text ?? "").trim();
	if (!targetText) {
		throw new BadRequestError("Focus item text is required");
	}
	const dailyDir = join(config.vaultPath, "daily");
	mkdirSync(dailyDir, { recursive: true });
	const path = join(dailyDir, "backlog.md");
	const raw = existsSync(path) ? readFileSync(path, "utf8") : "# Daily Focus\n";

	const lines = raw.split(/\r?\n/);
	while (lines.length > 0 && lines[lines.length - 1] === "") {
		lines.pop();
	}

	const outLines: string[] = [];
	let found = false;
	for (const line of lines) {
		const trimmed = line.trim();
		if (!found) {
			const parsed = parseFocusLine(trimmed);
			if (parsed && parsed.text === targetText) {
				found = true;
				if (req.remove) {
					continue;
				}
				const nextText = req.new_text?.trim() || targetText;
				const nextDone = req.toggle
					? !parsed.done
					: req.done !== undefined
						? req.done
						: req.new_text?.trim()
							? parsed.done
							: !parsed.done;
				const mark = nextDone ? "x" : " ";
				outLines.push(`- [${mark}] ${nextText}`);
				continue;
			}
		}
		outLines.push(line);
	}

	if (!found && !req.remove) {
		const initialDone = req.done ?? false;
		const mark = initialDone ? "x" : " ";
		outLines.push(`- [${mark}] ${targetText}`);
	}

	writeFileSync(path, `${outLines.join("\n")}\n`, "utf8");
	return readDailyBrief(config, db);
}
