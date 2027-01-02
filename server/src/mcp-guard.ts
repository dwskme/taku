import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MCP_PERMISSION_SUMMARY } from "./mcp-permissions.ts";
import { listTomlPlugins } from "./plugin-sdk.ts";
import { loadTokenLedger } from "./token-ledger.ts";

export interface Mcp2CliCommand {
	id: string;
	label: string;
	command: string;
	token_saving_note: string;
}

export interface Mcp2CliReport {
	mcp2cli_installed: boolean;
	install_hint: string;
	commands: Mcp2CliCommand[];
}

export interface CslAuditCheck {
	id: string;
	label: string;
	status: "ok" | "warn" | "fail";
	detail: string;
}

export interface CslAuditReport {
	ok: boolean;
	csl_installed: boolean;
	checks: CslAuditCheck[];
}

const SECRET_PATTERNS = [
	/\bsk-[A-Za-z0-9_-]{16,}\b/,
	/\bghp_[A-Za-z0-9]{20,}\b/,
	/\bxoxb-[A-Za-z0-9-]{20,}\b/,
];

export function buildMcp2CliCommands(vaultPath: string): Mcp2CliReport {
	const installed = Boolean(Bun.which("mcp2cli"));
	const commands: Mcp2CliCommand[] = [
		{
			id: "taku-mcp",
			label: "Taku Studio MCP (28 tools)",
			command: "mcp2cli --stdio 'bun run mcp' --list",
			token_saving_note: "Lists compact tool names on demand instead of injecting 28 schemas (~96% fewer tokens).",
		},
		{
			id: "taku-daily",
			label: "Run Taku daily_brief via CLI",
			command: "mcp2cli --stdio 'bun run mcp' daily_brief",
			token_saving_note: "Single-call execution with zero idle schema overhead.",
		},
	];

	for (const plugin of listTomlPlugins(vaultPath)) {
		if (!plugin.command) continue;
		const fullCmd = [plugin.command, ...(plugin.args ?? [])].join(" ");
		commands.push({
			id: `plugin-${plugin.id}`,
			label: `${plugin.name} (${plugin.id})`,
			command: `mcp2cli --stdio '${fullCmd}' --list`,
			token_saving_note: plugin.hints[0] || "Lazy CLI wrapper for vault plugin.",
		});
	}

	return {
		mcp2cli_installed: installed,
		install_hint: "Install globally: pipx install mcp2cli  (or uv tool install mcp2cli)",
		commands,
	};
}

export function runCslPolicyAudit(vaultPath: string, configPath: string): CslAuditReport {
	const cslInstalled = Boolean(Bun.which("csl-core") || Bun.which("csl"));
	const mcp2cliInstalled = Boolean(Bun.which("mcp2cli"));
	const checks: CslAuditCheck[] = [];

	checks.push({
		id: "csl-bin",
		label: "csl-core policy scanner",
		status: cslInstalled ? "ok" : "warn",
		detail: cslInstalled
			? "Installed and available in PATH"
			: "Optional CLI not installed — running built-in policy checks",
	});

	checks.push({
		id: "mcp2cli-bin",
		label: "mcp2cli token-saving wrapper",
		status: mcp2cliInstalled ? "ok" : "warn",
		detail: mcp2cliInstalled
			? "Installed and available in PATH"
			: "Optional CLI not installed — use `uv tool install mcp2cli`",
	});

	const filesToScan = [configPath, join(vaultPath, ".taku", "ai-routing.json")];
	const leakedIn: string[] = [];
	for (const file of filesToScan) {
		if (!existsSync(file)) continue;
		try {
			const text = readFileSync(file, "utf8");
			if (SECRET_PATTERNS.some((re) => re.test(text))) {
				leakedIn.push(file);
			}
		} catch {
			// skip unreadable file
		}
	}
	checks.push({
		id: "plaintext-secrets",
		label: "Plaintext secret scan (taku.toml & ai-routing.json)",
		status: leakedIn.length === 0 ? "ok" : "fail",
		detail:
			leakedIn.length === 0
				? "No plaintext API key patterns detected"
				: `Potential plaintext key detected in: ${leakedIn.join(", ")} — move to env var or AES-256-GCM vault`,
	});

	const gatedCount = MCP_PERMISSION_SUMMARY.filter((t) => t.tier === "external-gated").length;
	checks.push({
		id: "approval-gate",
		label: "External MCP approval gate",
		status: gatedCount > 0 ? "ok" : "warn",
		detail: `${gatedCount} external-gated tool(s) protected by pending_approvals`,
	});

	const ledger = loadTokenLedger(vaultPath);
	checks.push({
		id: "token-cap",
		label: "Daily token cap & kill-switch",
		status: ledger.daily_token_cap > 0 ? "ok" : "warn",
		detail: ledger.kill_switch
			? "Kill-switch currently ACTIVE (blocking paid calls)"
			: ledger.daily_token_cap > 0
				? `Daily cap active: ${ledger.daily_token_cap.toLocaleString()} tokens`
				: "No daily token cap set",
	});

	return {
		ok: !checks.some((c) => c.status === "fail"),
		csl_installed: cslInstalled,
		checks,
	};
}
