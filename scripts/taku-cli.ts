#!/usr/bin/env bun
import {
	discoverProviderModels,
	loadAiRouting,
	probeAiProviders,
	testProviderCompletion,
} from "../server/src/ai-routing.ts";
import { resolveConfig } from "../server/src/config.ts";
import { openReadyDb, searchRecords } from "../server/src/db.ts";
import { runVaultDoctor } from "../server/src/doctor.ts";
import { buildMcp2CliCommands, runCslPolicyAudit } from "../server/src/mcp-guard.ts";
import { createVaultBackupSnapshot, getOnboardingStatus } from "../server/src/onboarding.ts";
import { PLAYBOOK_CATALOG } from "../server/src/playbooks.ts";
import { checkTokenBudget } from "../server/src/token-ledger.ts";
import { listTones } from "../server/src/tones.ts";
import { ensureVaultDirs, getProject, reindexVault } from "../server/src/vault.ts";
import {
	buildCampaignBundle,
	buildLaunchKit,
	buildMorningTriage,
	readRecentGitCommits,
} from "../server/src/workflows.ts";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const positional = args.filter((a) => a !== "--json");
const cmd = positional[0] ?? "help";

function out(data: unknown, human?: string) {
	if (asJson) {
		console.log(JSON.stringify(data, null, 2));
	} else if (human !== undefined) {
		console.log(human);
	} else {
		console.log(JSON.stringify(data, null, 2));
	}
}

function showHelp() {
	console.log(`Taku CLI (v0.10.0-beta) — local-first, zero-daemon workbench

Usage: bun run taku -- <command> [args] [--json]

Commands:
  doctor                  Check vault directories, duplicate titles & SQLite FTS5
  onboarding              Check local tool readiness & fallback guidance
  audit                   Run csl-core policy audit & daily token budget check
  triage                  Build calm max-3 morning plan
  tones                   List writing tone & pre-prompt presets
  launch-kit <project>    Generate 4-channel launch kit (offline template, 0-quota)
  campaign <project>      Build campaign bundle Markdown for a project
  backup                  Write versioned vault backup snapshot manifest
  search <query>          Instant SQLite FTS5 search across the vault
  playbooks               List deterministic Yes/No playbooks
  mcp2cli                 Print low-token mcp2cli wrapper commands
  ai status               Show LLM provider workbench & active route
  ai probe                Probe all configured local/CLI/remote providers
  ai models <provider>    Discover live models from a provider endpoint
  ai test <provider>      Run a live completion/CLI test with latency
  help                    Show this help text

Tip: Set TAKU_VAULT_DIR=/tmp/taku-test to run safely against a sandbox vault.`);
}

async function main() {
	if (cmd === "help" || args.includes("--help") || args.includes("-h")) {
		showHelp();
		return;
	}

	const config = resolveConfig();
	ensureVaultDirs(config.vaultPath);
	const db = openReadyDb(config.dbPath);

	try {
		if (cmd === "doctor") {
			reindexVault(db, config.vaultPath);
			const report = runVaultDoctor(config.vaultPath, db);
			out(
				report,
				`Vault Doctor: ${report.summary}\n${report.checks.map((c) => `  [${c.status}] ${c.label}: ${c.detail}`).join("\n")}`,
			);
			return;
		}
		if (cmd === "onboarding") {
			const status = getOnboardingStatus(config.vaultPath, config.configPath);
			out(
				status,
				`Onboarding ready: ${status.ready}\n${status.steps.map((s) => `  [${s.ok ? "ok" : "opt"}] ${s.label}: ${s.detail}`).join("\n")}`,
			);
			return;
		}
		if (cmd === "audit") {
			const csl = runCslPolicyAudit(config.vaultPath, config.configPath);
			const budget = checkTokenBudget(config.vaultPath);
			out(
				{ ok: csl.ok && budget.allowed, csl, budget },
				`Security audit: ${csl.ok ? "PASS" : "FAIL"} | Token budget: ${budget.allowed ? "OK" : budget.reason}\n${csl.checks.map((c) => `  [${c.status}] ${c.label}: ${c.detail}`).join("\n")}`,
			);
			return;
		}
		if (cmd === "triage") {
			const triage = buildMorningTriage(config, db);
			out(
				triage,
				`Morning Triage (${triage.date}) — ${triage.note}\n${triage.top_three.map((t, i) => `  ${i + 1}. [${t.source}] ${t.title}`).join("\n")}`,
			);
			return;
		}
		if (cmd === "tones") {
			const tones = listTones(config.vaultPath);
			out(tones, tones.map((t) => `  ${t.slug} (${t.visual_theme}): ${t.summary}`).join("\n"));
			return;
		}
		if (cmd === "launch-kit") {
			const slug = positional[1];
			if (!slug) throw new Error("Usage: taku launch-kit <project-slug>");
			const project = getProject(config.vaultPath, slug);
			const commits = readRecentGitCommits(project?.repo_path ?? "", 10);
			const kit = buildLaunchKit(config.vaultPath, slug, commits);
			out(
				kit,
				`Launch Kit (offline template, 0-quota) — ${kit.title}\n\n=== LinkedIn ===\n${kit.linkedin}\n\n=== X Thread ===\n${kit.x_thread.join("\n\n")}\n\n=== Reddit ===\n${kit.reddit}\n\n=== Changelog ===\n${kit.changelog.join("\n")}`,
			);
			return;
		}
		if (cmd === "campaign") {
			const slug = positional[1];
			if (!slug) throw new Error("Usage: taku campaign <project-slug>");
			const bundle = buildCampaignBundle(config.vaultPath, slug);
			out(bundle, bundle.markdown);
			return;
		}
		if (cmd === "backup") {
			const snap = createVaultBackupSnapshot(config.vaultPath);
			out(snap, `Backup snapshot saved (${snap.file_count} files): ${snap.snapshot_path}`);
			return;
		}
		if (cmd === "search") {
			const query = positional.slice(1).join(" ").trim();
			if (!query) throw new Error("Usage: taku search <query>");
			reindexVault(db, config.vaultPath);
			const hits = searchRecords(db, query, 20);
			out({ query, hits }, hits.map((h) => `  [${h.kind}] ${h.title} — ${h.path}`).join("\n") || "No matches.");
			return;
		}
		if (cmd === "playbooks") {
			out(PLAYBOOK_CATALOG, PLAYBOOK_CATALOG.map((p) => `  ${p.id}: ${p.description}`).join("\n"));
			return;
		}
		if (cmd === "mcp2cli") {
			const report = buildMcp2CliCommands(config.vaultPath);
			out(
				report,
				`${report.mcp2cli_installed ? "mcp2cli installed" : report.install_hint}\n${report.commands.map((c) => `  ${c.label}\n    ${c.command}`).join("\n")}`,
			);
			return;
		}
		if (cmd === "ai") {
			const sub = positional[1] ?? "status";
			const policy = loadAiRouting(config.vaultPath);
			if (sub === "status") {
				out(
					policy,
					`Active: ${policy.active_provider} (${policy.active_model})\nProviders:\n${policy.providers.map((p) => `  [${p.enabled ? "on" : "off"}] ${p.id} (${p.kind}) ${p.default_model} ${p.base_url}`).join("\n")}`,
				);
				return;
			}
			if (sub === "probe") {
				const results = await probeAiProviders(policy);
				out(results, results.map((r) => `  [${r.available ? "ready" : "off"}] ${r.provider}: ${r.detail}`).join("\n"));
				return;
			}
			if (sub === "models") {
				const id = positional[2];
				const profile = policy.providers.find((p) => p.id === id);
				if (!profile) throw new Error(`Provider '${id}' not found`);
				const res = await discoverProviderModels(profile);
				out(res, `${id}: ${res.detail} (${res.latency_ms}ms)\n${res.models.map((m) => `  - ${m}`).join("\n")}`);
				return;
			}
			if (sub === "test") {
				const id = positional[2];
				const profile = policy.providers.find((p) => p.id === id);
				if (!profile) throw new Error(`Provider '${id}' not found`);
				const res = await testProviderCompletion(profile);
				out(res, `${id}: ${res.ok ? `OK (${res.latency_ms}ms) ${res.reply_preview}` : `FAIL (${res.latency_ms}ms) ${res.error}`}`);
				if (!res.ok) {
					process.exitCode = 1;
				}
				return;
			}
			throw new Error(`Unknown ai subcommand: ${sub}`);
		}

		showHelp();
		process.exitCode = 1;
	} finally {
		db.close();
	}
}

main().catch((err) => {
	console.error(err instanceof Error ? err.message : String(err));
	process.exit(1);
});
