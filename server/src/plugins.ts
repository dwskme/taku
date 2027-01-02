import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { loadSettings } from "./config.ts";
import type { PluginDescriptor, TakuConfig } from "./types.ts";
import { BadRequestError, NotFoundError, validateSlug } from "./vault.ts";

const REPO_ROOT = resolve(import.meta.dir, "../..");

export interface PluginCatalogEntry {
	id: string;
	name: string;
	category: string;
	stage: "experimental" | "coming_soon";
	description: string;
	template: {
		id: string;
		name: string;
		version: string;
		kind: "adapter" | "mcp-server" | "panel" | "hybrid";
		enabled: boolean;
		description: string;
		mcp?: { command: string; args: string[]; transport: "stdio" | "http" };
		endpoints?: string[];
	};
}

export const PLUGIN_CATALOG: PluginCatalogEntry[] = [
	{
		id: "mcp2cli",
		name: "mcp2cli (Token-Saving MCP Wrapper)",
		category: "tokens",
		stage: "experimental",
		description: "Convert MCP/OpenAPI servers into lazy CLI calls to save up to 96–99% schema tokens.",
		template: {
			id: "mcp2cli",
			name: "mcp2cli Wrapper",
			version: "0.1.0",
			kind: "adapter",
			enabled: false,
			description: "On-demand CLI bridge for heavy MCP servers (knowsuchagency/mcp2cli).",
		},
	},
	{
		id: "csl-core",
		name: "csl-core (MCP Security Scanner)",
		category: "security",
		stage: "experimental",
		description: "Local security policy scanner for MCP tool chains, file writes, and API spend.",
		template: {
			id: "csl-core",
			name: "csl-core Security Scanner",
			version: "0.1.0",
			kind: "adapter",
			enabled: false,
			description: "Enforce local MCP policy guardrails.",
		},
	},
	{
		id: "headroom",
		name: "Headroom Context Compressor",
		category: "tokens",
		stage: "experimental",
		description: "Compress large logs and tool outputs before sending to LLMs to cut token spend.",
		template: {
			id: "headroom",
			name: "Headroom Context Compressor",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Local token-saving context compression bridge.",
			mcp: { command: "npx", args: ["-y", "headroom-mcp"], transport: "stdio" },
		},
	},
	{
		id: "markdown-mcp",
		name: "Markdown URL/Doc Reader",
		category: "knowledge",
		stage: "experimental",
		description: "Convert local docs or web pages into clean, low-token Markdown.",
		template: {
			id: "markdown-mcp",
			name: "Markdown URL/Doc Reader",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Clean Markdown extraction MCP for research notes.",
			mcp: { command: "npx", args: ["-y", "markdown-mcp"], transport: "stdio" },
		},
	},
	{
		id: "mcp-server-git",
		name: "Git Repo MCP",
		category: "git",
		stage: "experimental",
		description: "Structured local git status, diff, and log access over stdio MCP.",
		template: {
			id: "mcp-server-git",
			name: "Git Repo MCP",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Read-first local git MCP server.",
			mcp: { command: "uvx", args: ["mcp-server-git"], transport: "stdio" },
		},
	},
	{
		id: "openpencil",
		name: "OpenPencil Design MCP",
		category: "visual",
		stage: "experimental",
		description: "Open-source local design canvas with built-in MCP for editable posters and cards.",
		template: {
			id: "openpencil",
			name: "OpenPencil Design MCP",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Local design tool MCP bridge (MIT).",
			mcp: { command: "npx", args: ["-y", "openpencil-mcp"], transport: "stdio" },
		},
	},
	{
		id: "layerback-mcp",
		name: "Layerback Poster MCP",
		category: "visual",
		stage: "experimental",
		description: "Programmatic layered poster and card SVG/PNG generation via local MCP.",
		template: {
			id: "layerback-mcp",
			name: "Layerback Poster MCP",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Template-driven graphic generation MCP.",
			mcp: { command: "npx", args: ["-y", "layerback-mcp"], transport: "stdio" },
		},
	},
	{
		id: "hyperframes",
		name: "HyperFrames Video Engine",
		category: "media",
		stage: "experimental",
		description: "Local HTML/CSS kinetic product explainer video renderer (Apache 2.0).",
		template: {
			id: "hyperframes",
			name: "HyperFrames Video Engine",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Local 30s product explainer generator.",
			mcp: { command: "npx", args: ["-y", "hyperframes-mcp"], transport: "stdio" },
		},
	},
	{
		id: "openshorts",
		name: "OpenShorts Local Clipper",
		category: "media",
		stage: "experimental",
		description: "Turn long recordings into crisp vertical/social clips locally.",
		template: {
			id: "openshorts",
			name: "OpenShorts Local Clipper",
			version: "0.1.0",
			kind: "adapter",
			enabled: false,
			description: "Local short-form clip adapter.",
		},
	},
	{
		id: "local-voice-mcp",
		name: "Local Voice MCP (Kokoro + Chatterbox)",
		category: "audio",
		stage: "experimental",
		description: "Offline voiceover generation via @codecraftersllc/local-voice-mcp.",
		template: {
			id: "local-voice-mcp",
			name: "Local Voice MCP",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Offline TTS MCP using Kokoro & Chatterbox.",
			mcp: {
				command: "npx",
				args: ["-y", "@codecraftersllc/local-voice-mcp"],
				transport: "stdio",
			},
		},
	},
	{
		id: "mlx-audio",
		name: "MLX Audio (Apple Silicon)",
		category: "audio",
		stage: "experimental",
		description: "Fast on-device TTS/STT on Apple Silicon via mlx-audio.",
		template: {
			id: "mlx-audio",
			name: "MLX Audio",
			version: "0.1.0",
			kind: "adapter",
			enabled: false,
			description: "Apple Silicon local speech pipeline.",
		},
	},
	{
		id: "lumenfilm",
		name: "LumenFilm Studio Bridge",
		category: "media",
		stage: "experimental",
		description: "Sync LumenFilm storyboards, cuts, and film logs directly into Taku Media Lab.",
		template: {
			id: "lumenfilm",
			name: "LumenFilm Studio Bridge",
			version: "0.1.0",
			kind: "hybrid",
			enabled: true,
			description: "Local bridge for LumenFilm storyboards and media assets.",
			endpoints: ["/api/media"],
		},
	},
	{
		id: "obsidian-sync",
		name: "Obsidian Live Graph Bridge",
		category: "knowledge",
		stage: "experimental",
		description: "Two-way wikilink & backlink indexing between Obsidian vaults and Taku Library.",
		template: {
			id: "obsidian-sync",
			name: "Obsidian Live Graph Bridge",
			version: "0.1.0",
			kind: "adapter",
			enabled: true,
			description: "Watch Obsidian backlinks and daily templates in real time.",
			endpoints: ["/api/library"],
		},
	},
	{
		id: "linear-mcp",
		name: "Linear Issues MCP",
		category: "planning",
		stage: "coming_soon",
		description: "Mirror Linear cycles and issues onto Taku's local Kanban board via MCP.",
		template: {
			id: "linear-mcp",
			name: "Linear Issues MCP",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Connect Linear workspace issues over MCP.",
			mcp: { command: "npx", args: ["-y", "mcp-remote", "https://mcp.linear.app/sse"], transport: "stdio" },
		},
	},
	{
		id: "raycast-bridge",
		name: "Raycast Quick Capture",
		category: "capture",
		stage: "experimental",
		description: "Capture focus items, notes, and drafts from Raycast directly into Taku's local HTTP API.",
		template: {
			id: "raycast-bridge",
			name: "Raycast Quick Capture",
			version: "0.1.0",
			kind: "adapter",
			enabled: true,
			description: "Quick-add focus tasks and library notes from Raycast scripts.",
			endpoints: ["/api/daily/focus", "/api/library"],
		},
	},
	{
		id: "notion-mcp",
		name: "Notion Import MCP",
		category: "knowledge",
		stage: "coming_soon",
		description: "Pull selected Notion pages into plain Markdown under ~/StudioVault/library/.",
		template: {
			id: "notion-mcp",
			name: "Notion Import MCP",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "One-way or two-way Markdown sync with Notion via MCP.",
		},
	},
	{
		id: "figma-mcp",
		name: "Figma Design Tokens MCP",
		category: "visual",
		stage: "coming_soon",
		description: "Pull design frames and token specs into Visual Lab for editorial cards.",
		template: {
			id: "figma-mcp",
			name: "Figma Design Tokens MCP",
			version: "0.1.0",
			kind: "mcp-server",
			enabled: false,
			description: "Inspect Figma frames and export specs to Visual Lab.",
		},
	},
	{
		id: "ollama-mlx",
		name: "Local Ollama / MLX Router",
		category: "ai",
		stage: "experimental",
		description: "Route summarization, tagging, and quick edits to local Apple Silicon models at 0 quota.",
		template: {
			id: "ollama-mlx",
			name: "Local Ollama / MLX Router",
			version: "0.1.0",
			kind: "adapter",
			enabled: true,
			description: "Connect local Ollama (127.0.0.1:11434) for zero-quota Tier 2 AI tasks.",
			endpoints: ["/api/ai/prompt"],
		},
	},
	{
		id: "apple-shortcuts",
		name: "Apple Shortcuts Webhook",
		category: "automation",
		stage: "experimental",
		description: "Trigger macOS/iOS Shortcuts from Taku webhooks and voice memos.",
		template: {
			id: "apple-shortcuts",
			name: "Apple Shortcuts Webhook",
			version: "0.1.0",
			kind: "adapter",
			enabled: true,
			description: "Bidirectional local webhook bridge for Apple Shortcuts.",
			endpoints: ["/api/hooks/shortcut"],
		},
	},
	{
		id: "excalidraw-sync",
		name: "Excalidraw Vault Canvas",
		category: "visual",
		stage: "coming_soon",
		description: "Save and version `.excalidraw` whiteboards inside ~/StudioVault/media/.",
		template: {
			id: "excalidraw-sync",
			name: "Excalidraw Vault Canvas",
			version: "0.1.0",
			kind: "panel",
			enabled: false,
			description: "Embedded Excalidraw whiteboard saved as local vault files.",
		},
	},
	{
		id: "hl-log-viewer",
		name: "hl / lnav Structured Log Inspector",
		category: "diagnostics",
		stage: "experimental",
		description: "Open Taku's JSONL error log in `hl` or `lnav` for instant terminal triage.",
		template: {
			id: "hl-log-viewer",
			name: "hl / lnav Structured Log Inspector",
			version: "0.1.0",
			kind: "adapter",
			enabled: true,
			description: "Structured JSONL log viewer companion for .taku/taku.log.jsonl.",
			endpoints: ["/api/logs"],
		},
	},
	{
		id: "rss-digest",
		name: "Calm RSS Reader & Clipper",
		category: "knowledge",
		stage: "coming_soon",
		description: "Follow engineering blogs offline and clip highlights straight to Library.",
		template: {
			id: "rss-digest",
			name: "Calm RSS Reader & Clipper",
			version: "0.1.0",
			kind: "adapter",
			enabled: false,
			description: "Local RSS inbox with 1-click Markdown clipping.",
		},
	},
	{
		id: "calendar-bridge",
		name: "macOS Calendar Timeblock Bridge",
		category: "planning",
		stage: "coming_soon",
		description: "Read-only today's events strip on Desk alongside Focus items.",
		template: {
			id: "calendar-bridge",
			name: "macOS Calendar Timeblock Bridge",
			version: "0.1.0",
			kind: "adapter",
			enabled: false,
			description: "Calm read-only macOS Calendar agenda for Desk.",
		},
	},
];

const BUILTIN_IDS = new Set(["taku-mcp", "kiroku", "apple-reminders", "kept"]);

function pluginStateFile(vaultPath: string): string {
	return join(vaultPath, ".taku", "plugins-state.json");
}

function readPluginStateOverrides(vaultPath: string): Record<string, boolean> {
	const path = pluginStateFile(vaultPath);
	if (!existsSync(path)) return {};
	try {
		const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
		const out: Record<string, boolean> = {};
		for (const [k, v] of Object.entries(raw)) {
			if (typeof v === "boolean") out[k] = v;
		}
		return out;
	} catch {
		return {};
	}
}

function writePluginStateOverride(vaultPath: string, id: string, enabled: boolean): void {
	const path = pluginStateFile(vaultPath);
	mkdirSync(dirname(path), { recursive: true });
	const current = readPluginStateOverrides(vaultPath);
	current[id] = enabled;
	writeFileSync(path, `${JSON.stringify(current, null, 2)}\n`, "utf8");
}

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
	catalog: PluginCatalogEntry[];
	mcp_config_snippet: Record<string, unknown>;
} {
	const { settings } = loadSettings(config.configPath);
	const overrides = readPluginStateOverrides(config.vaultPath);
	const mcpScript = join(REPO_ROOT, "server", "src", "mcp.ts");

	const takuMcpEnabled = overrides["taku-mcp"] ?? true;
	const kirokuEnabled = overrides.kiroku ?? config.kirokuEnabled;
	const remindersEnabled = overrides["apple-reminders"] ?? config.enableReminders;
	const keptEnabled = overrides.kept ?? settings.adapters.kept_enabled;

	const builtins: PluginDescriptor[] = [
		{
			id: "taku-mcp",
			name: "Taku Studio MCP Server",
			version: "0.10.0-beta",
			source: "builtin",
			kind: "mcp-server",
			enabled: takuMcpEnabled,
			available: true,
			description:
				"Bidirectional stdio MCP server exposing 20 zero-think vault/content/focus/task/GitHub tools and 4 playbooks for Antigravity, Claude Code, and other MCP clients.",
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
			enabled: kirokuEnabled,
			available: kirokuEnabled && existsSync(config.kirokuDbPath),
			description: "Read-only SQLite adapter surfacing active watching/reading items on Desk.",
			endpoints: ["/api/kiroku"],
		},
		{
			id: "apple-reminders",
			name: "Apple Reminders",
			version: "1.0.0",
			source: "builtin",
			kind: "adapter",
			enabled: remindersEnabled,
			available: remindersEnabled && process.platform === "darwin",
			description: "Read-only macOS Reminders adapter (2s osascript timeout) for Daily Brief.",
			endpoints: ["/api/daily"],
		},
		{
			id: "kept",
			name: "Kept Local Bookmarks",
			version: "1.0.0",
			source: "builtin",
			kind: "adapter",
			enabled: keptEnabled,
			available: keptEnabled,
			description: `Optional local bookmarks bridge (${settings.adapters.kept_url}).`,
		},
	];

	const vaultPlugins = loadVaultPlugins(config.vaultPath);

	return {
		plugins: [...builtins, ...vaultPlugins],
		catalog: PLUGIN_CATALOG,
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

export function createVaultPlugin(
	config: TakuConfig,
	input: {
		id: string;
		name?: string;
		version?: string;
		kind?: "adapter" | "mcp-server" | "panel" | "hybrid";
		enabled?: boolean;
		description?: string;
		mcp?: { command: string; args: string[]; transport: "stdio" | "http" };
		endpoints?: string[];
	},
): PluginDescriptor {
	const id = input.id?.trim();
	if (!id) throw new BadRequestError("Plugin id is required");
	validateSlug(id);
	if (BUILTIN_IDS.has(id)) {
		throw new BadRequestError(`Cannot overwrite built-in plugin: ${id}`);
	}

	const manifestRel = `plugins/${id}/taku-plugin.json`;
	const manifestAbs = join(config.vaultPath, manifestRel);
	mkdirSync(dirname(manifestAbs), { recursive: true });

	const manifest = {
		id,
		name: input.name?.trim() || id,
		version: input.version?.trim() || "0.1.0",
		kind: input.kind || "hybrid",
		enabled: input.enabled ?? true,
		description: input.description?.trim() || "Custom local plugin.",
		...(input.mcp ? { mcp: input.mcp } : {}),
		...(Array.isArray(input.endpoints) ? { endpoints: input.endpoints } : {}),
	};

	writeFileSync(manifestAbs, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

	return {
		...manifest,
		source: "vault",
		available: true,
		manifest_path: manifestRel,
	};
}

export function togglePlugin(
	config: TakuConfig,
	id: string,
	enabled: boolean,
): PluginDescriptor {
	validateSlug(id);
	if (typeof enabled !== "boolean") {
		throw new BadRequestError("enabled boolean is required");
	}

	if (BUILTIN_IDS.has(id)) {
		writePluginStateOverride(config.vaultPath, id, enabled);
		const updated = listPlugins(config).plugins.find((p) => p.id === id);
		if (!updated) throw new NotFoundError(`Plugin not found: ${id}`);
		return updated;
	}

	const manifestAbs = join(config.vaultPath, "plugins", id, "taku-plugin.json");
	if (!existsSync(manifestAbs)) {
		throw new NotFoundError(`Plugin not found: ${id}`);
	}
	const current = JSON.parse(readFileSync(manifestAbs, "utf8")) as Record<string, unknown>;
	current.enabled = enabled;
	writeFileSync(manifestAbs, `${JSON.stringify(current, null, 2)}\n`, "utf8");

	const updated = listPlugins(config).plugins.find((p) => p.id === id);
	if (!updated) throw new NotFoundError(`Plugin not found: ${id}`);
	return updated;
}

export function deleteVaultPlugin(config: TakuConfig, id: string): { ok: true; deleted: string } {
	validateSlug(id);
	if (BUILTIN_IDS.has(id)) {
		throw new BadRequestError(`Built-in plugin '${id}' cannot be deleted; disable it instead.`);
	}
	const dirAbs = join(config.vaultPath, "plugins", id);
	if (!existsSync(dirAbs)) {
		throw new NotFoundError(`Plugin not found: ${id}`);
	}
	rmSync(dirAbs, { recursive: true, force: true });
	return { ok: true, deleted: id };
}
