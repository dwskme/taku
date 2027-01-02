import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parse as parseToml, stringify as stringifyToml } from "smol-toml";
import type {
	ProfileConfig,
	ProjectConfigOverride,
	TakuConfig,
	TakuTomlSettings,
} from "./types.ts";

const REPO_ROOT = resolve(import.meta.dir, "../..");

export function expandHome(input: string): string {
	if (!input) return input;
	if (input === "~") return homedir();
	if (input.startsWith("~/")) {
		return join(homedir(), input.slice(2));
	}
	return input;
}

export function defaultProfileConfig(): ProfileConfig {
	return {
		id: "default",
		name: "Studio Author",
		headline: "Builder & Software Engineer",
		initials: "SA",
		handle: "@author",
		reddit_user: "u/author",
		subreddit: "r/SideProject",
		blog_domain: "example.dev",
	};
}

export function defaultTomlSettings(): TakuTomlSettings {
	return {
		studio: {
			name: "Taku",
			host: "127.0.0.1",
			port: 4177,
			vault_path: "~/StudioVault",
			index_db_path: "~/StudioVault/.taku/index.db",
			vaults: [],
		},
		profile: defaultProfileConfig(),
		profiles: [],
		brand: {
			brand_kit_path: "",
			site_root: "",
		},
		radar: {
			dev_roots: ["~/Development/apps", "~/Development/ai", "~/Development/web"],
			ignore_dirs: ["node_modules", "target", ".git", "dist"],
		},
		adapters: {
			kiroku_enabled: false,
			kiroku_db_path: "~/.kiroku/library.db",
			apple_reminders_enabled: false,
			kept_enabled: false,
			kept_url: "http://127.0.0.1:8000",
		},
		tools: {
			qmd: "qmd",
			takumi: "takumi",
			typst: "typst",
			d2: "d2",
			freeze: "freeze",
			vhs: "vhs",
			ffmpeg: "ffmpeg",
			dagu: "dagu",
		},
	};
}

export function resolveConfigPath(): string {
	if (process.env.TAKU_CONFIG_PATH) {
		return expandHome(process.env.TAKU_CONFIG_PATH);
	}
	return join(REPO_ROOT, "taku.toml");
}

function mergeProfile(base: ProfileConfig, raw: Record<string, unknown>): ProfileConfig {
	return {
		id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : base.id,
		name: typeof raw.name === "string" ? raw.name : base.name,
		headline: typeof raw.headline === "string" ? raw.headline : base.headline,
		initials: typeof raw.initials === "string" ? raw.initials : base.initials,
		handle: typeof raw.handle === "string" ? raw.handle : base.handle,
		reddit_user: typeof raw.reddit_user === "string" ? raw.reddit_user : base.reddit_user,
		subreddit: typeof raw.subreddit === "string" ? raw.subreddit : base.subreddit,
		blog_domain: typeof raw.blog_domain === "string" ? raw.blog_domain : base.blog_domain,
		site_root: typeof raw.site_root === "string" ? raw.site_root : base.site_root,
		brand_kit_path:
			typeof raw.brand_kit_path === "string" ? raw.brand_kit_path : base.brand_kit_path,
	};
}

function mergeSettings(base: TakuTomlSettings, raw: Record<string, unknown>): TakuTomlSettings {
	const studio = (raw.studio ?? {}) as Record<string, unknown>;
	const profileRaw = (raw.profile ?? {}) as Record<string, unknown>;
	const profilesRaw = Array.isArray(raw.profiles) ? raw.profiles : base.profiles;
	const brand = (raw.brand ?? {}) as Record<string, unknown>;
	const radar = (raw.radar ?? {}) as Record<string, unknown>;
	const adapters = (raw.adapters ?? {}) as Record<string, unknown>;
	const tools = (raw.tools ?? {}) as Record<string, unknown>;

	const stringRecord: Record<string, string> = { ...base.tools };
	for (const [k, v] of Object.entries(tools)) {
		if (typeof v === "string") stringRecord[k] = v;
	}

	const mergedProfile = mergeProfile(base.profile, profileRaw);
	const mergedProfiles = profilesRaw
		.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
		.map((item, idx) =>
			mergeProfile(
				{
					...mergedProfile,
					id: `persona-${idx + 1}`,
				},
				item,
			),
		);

	return {
		studio: {
			name: typeof studio.name === "string" ? studio.name : base.studio.name,
			host: typeof studio.host === "string" ? studio.host : base.studio.host,
			port: typeof studio.port === "number" ? studio.port : base.studio.port,
			vault_path: typeof studio.vault_path === "string" ? studio.vault_path : base.studio.vault_path,
			index_db_path:
				typeof studio.index_db_path === "string"
					? studio.index_db_path
					: base.studio.index_db_path,
			vaults: Array.isArray(studio.vaults)
				? studio.vaults.filter((x): x is string => typeof x === "string")
				: (base.studio.vaults ?? []),
		},
		profile: mergedProfile,
		profiles: mergedProfiles,
		brand: {
			brand_kit_path:
				typeof brand.brand_kit_path === "string"
					? brand.brand_kit_path
					: base.brand.brand_kit_path,
			site_root: typeof brand.site_root === "string" ? brand.site_root : base.brand.site_root,
		},
		radar: {
			dev_roots: Array.isArray(radar.dev_roots)
				? radar.dev_roots.filter((x): x is string => typeof x === "string")
				: base.radar.dev_roots,
			ignore_dirs: Array.isArray(radar.ignore_dirs)
				? radar.ignore_dirs.filter((x): x is string => typeof x === "string")
				: base.radar.ignore_dirs,
		},
		adapters: {
			kiroku_enabled:
				typeof adapters.kiroku_enabled === "boolean"
					? adapters.kiroku_enabled
					: base.adapters.kiroku_enabled,
			kiroku_db_path:
				typeof adapters.kiroku_db_path === "string"
					? adapters.kiroku_db_path
					: base.adapters.kiroku_db_path,
			apple_reminders_enabled:
				typeof adapters.apple_reminders_enabled === "boolean"
					? adapters.apple_reminders_enabled
					: base.adapters.apple_reminders_enabled,
			kept_enabled:
				typeof adapters.kept_enabled === "boolean"
					? adapters.kept_enabled
					: base.adapters.kept_enabled,
			kept_url: typeof adapters.kept_url === "string" ? adapters.kept_url : base.adapters.kept_url,
		},
		tools: stringRecord,
	};
}

export function loadProjectConfig(repoPath: string): ProjectConfigOverride | null {
	if (!repoPath) return null;
	const projectTomlPath = join(expandHome(repoPath), "taku.project.toml");
	if (!existsSync(projectTomlPath)) return null;
	try {
		const raw = parseToml(readFileSync(projectTomlPath, "utf8")) as Record<string, unknown>;
		const profileRaw =
			raw.profile && typeof raw.profile === "object"
				? (raw.profile as Record<string, unknown>)
				: undefined;
		const override: ProjectConfigOverride = {};
		if (typeof raw.persona === "string" && raw.persona.trim()) {
			override.persona = raw.persona.trim();
		}
		if (typeof raw.site_root === "string") override.site_root = raw.site_root;
		if (typeof raw.brand_kit_path === "string") override.brand_kit_path = raw.brand_kit_path;
		if (profileRaw) {
			const p: Partial<ProfileConfig> = {};
			for (const key of [
				"id",
				"name",
				"headline",
				"initials",
				"handle",
				"reddit_user",
				"subreddit",
				"blog_domain",
				"site_root",
				"brand_kit_path",
			] as const) {
				if (typeof profileRaw[key] === "string") p[key] = profileRaw[key];
			}
			override.profile = p;
		}
		return override;
	} catch {
		return null;
	}
}

export function resolveEffectiveProfile(
	settings: TakuTomlSettings,
	opts?: { personaId?: string; repoPath?: string },
): { profile: ProfileConfig; personas: ProfileConfig[]; project_override: boolean } {
	const base = settings.profile ?? defaultProfileConfig();
	const allPersonas: ProfileConfig[] = [base, ...(settings.profiles ?? []).filter((p) => p.id !== base.id)];

	const projectOverride = opts?.repoPath ? loadProjectConfig(opts.repoPath) : null;
	const wantedPersonaId = opts?.personaId || projectOverride?.persona || "";
	const matchedPersona = wantedPersonaId
		? allPersonas.find((p) => p.id === wantedPersonaId)
		: undefined;

	let effective: ProfileConfig = { ...(matchedPersona ?? base) };
	if (projectOverride?.profile) {
		effective = { ...effective, ...projectOverride.profile };
	}
	if (projectOverride?.site_root !== undefined) {
		effective.site_root = projectOverride.site_root;
	}
	if (projectOverride?.brand_kit_path !== undefined) {
		effective.brand_kit_path = projectOverride.brand_kit_path;
	}

	return {
		profile: effective,
		personas: allPersonas,
		project_override: Boolean(projectOverride),
	};
}

export function loadSettings(configPath = resolveConfigPath()): {
	path: string;
	exists: boolean;
	settings: TakuTomlSettings;
} {
	const defaults = defaultTomlSettings();
	if (!existsSync(configPath)) {
		const examplePath = join(REPO_ROOT, "taku.example.toml");
		if (existsSync(examplePath)) {
			try {
				const parsed = parseToml(readFileSync(examplePath, "utf8")) as Record<string, unknown>;
				return { path: configPath, exists: false, settings: mergeSettings(defaults, parsed) };
			} catch {
				return { path: configPath, exists: false, settings: defaults };
			}
		}
		return { path: configPath, exists: false, settings: defaults };
	}

	const raw = readFileSync(configPath, "utf8");
	const parsed = parseToml(raw) as Record<string, unknown>;
	return { path: configPath, exists: true, settings: mergeSettings(defaults, parsed) };
}

export function saveSettings(
	incoming: Partial<TakuTomlSettings>,
	configPath = resolveConfigPath(),
): { path: string; settings: TakuTomlSettings } {
	const current = loadSettings(configPath).settings;
	const merged = mergeSettings(current, incoming as Record<string, unknown>);
	const tomlText = `${stringifyToml(merged as unknown as Record<string, unknown>).trim()}\n`;
	writeFileSync(configPath, tomlText, "utf8");
	return { path: configPath, settings: merged };
}

export function resolveConfig(configPathOverride?: string): TakuConfig {
	const configPath = configPathOverride ? expandHome(configPathOverride) : resolveConfigPath();
	const { settings } = loadSettings(configPath);

	const envVault = process.env.TAKU_VAULT_DIR || process.env.TAKU_VAULT_PATH;
	const vaultPath = expandHome(envVault || settings.studio.vault_path);
	const dbPath = expandHome(
		process.env.TAKU_DB_PATH ||
			(envVault ? join(vaultPath, ".taku", "index.db") : settings.studio.index_db_path),
	);

	const rawPort = process.env.TAKU_PORT ? Number(process.env.TAKU_PORT) : settings.studio.port;
	const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 4177;

	const devRoots = process.env.TAKU_DEV_ROOTS
		? process.env.TAKU_DEV_ROOTS.split(":")
				.map((s) => expandHome(s.trim()))
				.filter(Boolean)
		: settings.radar.dev_roots.map((r) => expandHome(r));

	const enableReminders =
		process.env.TAKU_ENABLE_REMINDERS !== undefined
			? process.env.TAKU_ENABLE_REMINDERS !== "false" && process.env.TAKU_ENABLE_REMINDERS !== "0"
			: settings.adapters.apple_reminders_enabled;

	return {
		configPath,
		vaultPath,
		dbPath,
		host: process.env.TAKU_HOST || settings.studio.host || "127.0.0.1",
		port,
		corsOrigin: process.env.TAKU_CORS_ORIGIN || "http://localhost:5173",
		devRoots,
		ignoreDirs: settings.radar.ignore_dirs,
		siteRoot: expandHome(process.env.TAKU_SITE_ROOT || settings.brand.site_root),
		brandKitPath: expandHome(process.env.TAKU_BRAND_KIT_PATH || settings.brand.brand_kit_path),
		kirokuDbPath: expandHome(process.env.TAKU_KIROKU_DB || settings.adapters.kiroku_db_path),
		kirokuEnabled: settings.adapters.kiroku_enabled,
		enableReminders,
		agyBin: expandHome(process.env.TAKU_AGY_BIN || join(homedir(), ".local", "bin", "agy")),
	};
}

export function refreshRuntimeConfig(config: TakuConfig): TakuConfig {
	const next = resolveConfig(config.configPath);
	config.devRoots = next.devRoots;
	config.ignoreDirs = next.ignoreDirs;
	config.siteRoot = next.siteRoot;
	config.brandKitPath = next.brandKitPath;
	config.kirokuDbPath = next.kirokuDbPath;
	config.kirokuEnabled = next.kirokuEnabled;
	config.enableReminders = next.enableReminders;
	return config;
}
