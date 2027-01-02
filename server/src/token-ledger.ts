import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface TokenLedgerEntry {
	ts: string;
	provider: string;
	tokens_in: number;
	tokens_out: number;
}

export interface TokenLedger {
	date: string;
	daily_token_cap: number;
	kill_switch: boolean;
	total_in: number;
	total_out: number;
	calls: number;
	recent: TokenLedgerEntry[];
}

function todayIso(): string {
	return new Date().toISOString().slice(0, 10);
}

function ledgerPath(vaultPath: string): string {
	return join(vaultPath, ".taku", "token-ledger.json");
}

function emptyLedger(): TokenLedger {
	return {
		date: todayIso(),
		daily_token_cap: 200_000,
		kill_switch: false,
		total_in: 0,
		total_out: 0,
		calls: 0,
		recent: [],
	};
}

export function loadTokenLedger(vaultPath: string): TokenLedger {
	const file = ledgerPath(vaultPath);
	if (!existsSync(file)) return emptyLedger();
	try {
		const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<TokenLedger>;
		const isToday = raw.date === todayIso();
		return {
			date: todayIso(),
			daily_token_cap:
				typeof raw.daily_token_cap === "number" && raw.daily_token_cap >= 0
					? Math.round(raw.daily_token_cap)
					: 200_000,
			kill_switch: Boolean(raw.kill_switch),
			total_in: isToday && typeof raw.total_in === "number" ? raw.total_in : 0,
			total_out: isToday && typeof raw.total_out === "number" ? raw.total_out : 0,
			calls: isToday && typeof raw.calls === "number" ? raw.calls : 0,
			recent: isToday && Array.isArray(raw.recent) ? raw.recent.slice(-25) : [],
		};
	} catch {
		return emptyLedger();
	}
}

function saveLedger(vaultPath: string, ledger: TokenLedger): void {
	const dir = join(vaultPath, ".taku");
	mkdirSync(dir, { recursive: true });
	writeFileSync(ledgerPath(vaultPath), `${JSON.stringify(ledger, null, 2)}\n`, "utf8");
}

export function recordTokenUsage(
	vaultPath: string,
	usage: { provider: string; tokens_in: number; tokens_out: number },
): TokenLedger {
	const ledger = loadTokenLedger(vaultPath);
	const tin = Math.max(0, Math.round(usage.tokens_in || 0));
	const tout = Math.max(0, Math.round(usage.tokens_out || 0));
	ledger.total_in += tin;
	ledger.total_out += tout;
	ledger.calls += 1;
	ledger.recent.push({
		ts: new Date().toISOString(),
		provider: usage.provider || "unknown",
		tokens_in: tin,
		tokens_out: tout,
	});
	if (ledger.recent.length > 25) ledger.recent = ledger.recent.slice(-25);
	saveLedger(vaultPath, ledger);
	return ledger;
}

export function setTokenLimits(
	vaultPath: string,
	limits: { daily_token_cap?: number; kill_switch?: boolean },
): TokenLedger {
	const ledger = loadTokenLedger(vaultPath);
	if (typeof limits.daily_token_cap === "number" && Number.isFinite(limits.daily_token_cap)) {
		ledger.daily_token_cap = Math.max(0, Math.round(limits.daily_token_cap));
	}
	if (typeof limits.kill_switch === "boolean") {
		ledger.kill_switch = limits.kill_switch;
	}
	saveLedger(vaultPath, ledger);
	return ledger;
}

export function checkTokenBudget(vaultPath: string): {
	allowed: boolean;
	reason?: string;
	remaining_tokens: number;
} {
	const ledger = loadTokenLedger(vaultPath);
	const used = ledger.total_in + ledger.total_out;
	const remaining = Math.max(0, ledger.daily_token_cap - used);
	if (ledger.kill_switch) {
		return { allowed: false, reason: "AI kill switch is active", remaining_tokens: 0 };
	}
	if (ledger.daily_token_cap > 0 && used >= ledger.daily_token_cap) {
		return {
			allowed: false,
			reason: `Daily token cap reached (${used}/${ledger.daily_token_cap})`,
			remaining_tokens: 0,
		};
	}
	return { allowed: true, remaining_tokens: remaining };
}
