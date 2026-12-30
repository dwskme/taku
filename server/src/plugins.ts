import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadSettings } from "./config.ts";
import type { PluginDescriptor, TakuConfig } from "./types.ts";

const REPO_ROOT = resolve(import.meta.dir, "../..");

function loadVaultPlugins(vaultPath: string): PluginDescriptor[] {
	const pluginsDir = join(vaultPath, "plugins");
	if (!existsSync(pluginsDir)) return [];
	const out: PluginDescriptor[] = [];

	for (const entry of readdirSync(pluginsDir, { withFileTypes: true })) {
		if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
		const manifestRel = `plugins/${entry.name}/taku-plugin.json`;
		const manifestAbs = join(vaultPath, manifestRel);
		if (!existsSync(manifestAbs)) continue;

		try {
			const raw = JSON.parse(readFileSync(manifestAbs, "utf8")) as Record<string, unknown>;
			const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : entry.name;
			const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : id;
			const version = typeof raw.version === "string" ? raw.version : "0.1.0";
			const kindRaw = typeof raw.kind === "string" ? raw.kind : "hybrid";
			const kind =
				kindRaw === "adapter" ||
				kindRaw === "mcp-server" ||
				kindRaw === "panel" ||
				kindRaw === "hybrid"
					? kindRaw
					: "hybrid";
			const enabled = typeof raw.enabled === "boolean" ? raw.enabled : true;
			const description =
				typeof raw.description === "string"
					? raw.description
					: "Custom local plugin loaded from vault plugins/.";

			let mcp: PluginDescriptor["mcp"];
			if (raw.mcp && typeof raw.mcp === "object") {
				const m = raw.mcp as Record<string, unknown>;
				if (typeof m.command === "string") {
					mcp = {
						command: m.command,
						args: Array.isArray(m.args)
							? m.args.filter((a): a is string => typeof a === "string")
							: [],
						transport: m.transport === "http" ? "http" : "stdio",
					};
				}
			}

			const endpoints = Array.isArray(raw.endpoints)
				? raw.endpoints.filter((e): e is string => typeof e === "string")
				: undefined;

			out.push({
				id,
				name,
				version,
				source: "vault",
				kind,
				enabled,
				available: true,
				description,
				manifest_path: manifestRel,
				mcp,
				endpoints,
			});
		} catch {
			out.push({
				id: entry.name,
				name: entry.name,
				version: "0.0.0",
				source: "vault",
				kind: "hybrid",
				enabled: false,
				available: false,
				description: `Invalid JSON in ${manifestRel}`,
				manifest_path: manifestRel,
			});
		}
	}

	return out;
}

export function listPlugins(config: TakuConfig): {
	plugins: PluginDescriptor[];
	mcp_config_snippet: Record<string, unknown>;
} {
	const { settings } = loadSettings(config.configPath);
	const mcpScript = join(REPO_ROOT, "server", "src", "mcp.ts");

	const builtins: PluginDescriptor[] = [
		{
			id: "taku-mcp",
			name: "Taku Studio MCP Server",
			version: "0.7.5-beta",
			source: "builtin",
			kind: "mcp-server",
			enabled: true,
			available: true,
			description:
				"Bidirectional stdio MCP server exposing 14 zero-think vault/content/focus tools and 4 playbooks for Antigravity, Claude Code, and other MCP clients.",
			mcp: {
				command: "bun",
				args: [mcpScript],
				transport: "stdio",
			},
			endpoints: ["/api/ai/prompt", "/api/events"],
		},
		{
			id: "kiroku",
			name: "Kiroku Media Library",
			version: "1.0.0",
			source: "builtin",
			kind: "adapter",
			enabled: config.kirokuEnabled,
			available: config.kirokuEnabled && existsSync(config.kirokuDbPath),
			description: "Read-only SQLite adapter surfacing active watching/reading items on Desk.",
			endpoints: ["/api/kiroku"],
		},
		{
			id: "apple-reminders",
			name: "Apple Reminders",
			version: "1.0.0",
			source: "builtin",
			kind: "adapter",
			enabled: config.enableReminders,
			available: config.enableReminders && process.platform === "darwin",
			description: "Read-only macOS Reminders adapter (2s osascript timeout) for Daily Brief.",
			endpoints: ["/api/daily"],
		},
		{
			id: "kept",
			name: "Kept Local Bookmarks",
			version: "1.0.0",
			source: "builtin",
			kind: "adapter",
			enabled: settings.adapters.kept_enabled,
			available: settings.adapters.kept_enabled,
			description: `Optional local bookmarks bridge (${settings.adapters.kept_url}).`,
		},
	];

	const vaultPlugins = loadVaultPlugins(config.vaultPath);

	return {
		plugins: [...builtins, ...vaultPlugins],
		mcp_config_snippet: {
			mcpServers: {
				taku: {
					command: "bun",
					args: [mcpScript],
				},
			},
		},
	};
}
