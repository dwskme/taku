import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { expandHome } from "./config.ts";

export type AiProviderKind =
	| "instant"
	| "ollama"
	| "mlx-serve"
	| "rapid-mlx"
	| "lmstudio"
	| "agy"
	| "claude"
	| "codex"
	| "openai-compat"
	| (string & {});

export type AiTaskKind =
	| "triage"
	| "draft"
	| "critique"
	| "diagram"
	| "video_script"
	| "log_fix"
	| "research";

export interface AiProviderProfile {
	id: string;
	name: string;
	kind: "builtin" | "local-http" | "openai-compat" | "cli";
	base_url: string;
	default_model: string;
	api_key_env: string;
	temperature: number;
	max_tokens: number;
	timeout_ms: number;
	enabled: boolean;
}

export interface AiTaskRoute {
	provider: AiProviderKind;
	model: string;
	hint: string;
}

export interface AiThresholds {
	max_local_chars: number;
	auto_escalate_to_pro: boolean;
	daily_pro_calls_cap: number;
}

export interface AiEndpoints {
	ollama: string;
	mlx_serve: string;
	rapid_mlx: string;
}

export interface AiRoutingPolicy {
	active_provider: AiProviderKind;
	active_model: string;
	endpoints: AiEndpoints;
	providers: AiProviderProfile[];
	matrix: Record<AiTaskKind, AiTaskRoute>;
	thresholds: AiThresholds;
}

export interface AiProbeResult {
	provider: AiProviderKind;
	available: boolean;
	mode: "local-builtin" | "http" | "cli";
	detail: string;
}

export interface ModelDiscoveryResult {
	ok: boolean;
	models: string[];
	latency_ms: number;
	detail: string;
}

export interface ProviderTestResult {
	ok: boolean;
	latency_ms: number;
	reply_preview: string;
	error?: string;
}

export function defaultAiProviders(): AiProviderProfile[] {
	return [
		{
			id: "instant",
			name: "Instant (Rule Engine)",
			kind: "builtin",
			base_url: "",
			default_model: "rule-engine",
			api_key_env: "",
			temperature: 0,
			max_tokens: 0,
			timeout_ms: 1000,
			enabled: true,
		},
		{
			id: "ollama",
			name: "Ollama (Local)",
			kind: "local-http",
			base_url: "http://127.0.0.1:11434",
			default_model: "qwen2.5:7b",
			api_key_env: "",
			temperature: 0.4,
			max_tokens: 1024,
			timeout_ms: 15000,
			enabled: true,
		},
		{
			id: "mlx-serve",
			name: "mlx-serve (Apple Silicon)",
			kind: "local-http",
			base_url: "http://127.0.0.1:8080",
			default_model: "qwen2.5-coder:7b",
			api_key_env: "",
			temperature: 0.3,
			max_tokens: 1024,
			timeout_ms: 15000,
			enabled: false,
		},
		{
			id: "rapid-mlx",
			name: "Rapid-MLX (Apple Silicon)",
			kind: "local-http",
			base_url: "http://127.0.0.1:8081",
			default_model: "qwen2.5:7b",
			api_key_env: "",
			temperature: 0.4,
			max_tokens: 1024,
			timeout_ms: 15000,
			enabled: false,
		},
		{
			id: "lmstudio",
			name: "LM Studio (Local)",
			kind: "local-http",
			base_url: "http://127.0.0.1:1234",
			default_model: "local-model",
			api_key_env: "",
			temperature: 0.4,
			max_tokens: 1024,
			timeout_ms: 15000,
			enabled: false,
		},
		{
			id: "agy",
			name: "Antigravity CLI",
			kind: "cli",
			base_url: "",
			default_model: "default",
			api_key_env: "",
			temperature: 0.4,
			max_tokens: 2048,
			timeout_ms: 30000,
			enabled: true,
		},
		{
			id: "claude",
			name: "Claude CLI",
			kind: "cli",
			base_url: "",
			default_model: "default",
			api_key_env: "",
			temperature: 0.4,
			max_tokens: 2048,
			timeout_ms: 30000,
			enabled: true,
		},
		{
			id: "codex",
			name: "Codex CLI",
			kind: "cli",
			base_url: "",
			default_model: "default",
			api_key_env: "",
			temperature: 0.3,
			max_tokens: 2048,
			timeout_ms: 30000,
			enabled: true,
		},
		{
			id: "openai-compat",
			name: "OpenAI-Compatible API",
			kind: "openai-compat",
			base_url: "https://api.openai.com/v1",
			default_model: "gpt-4o-mini",
			api_key_env: "OPENAI_API_KEY",
			temperature: 0.4,
			max_tokens: 1024,
			timeout_ms: 15000,
			enabled: false,
		},
	];
}

export function defaultAiRouting(): AiRoutingPolicy {
	return {
		active_provider: "instant",
		active_model: "qwen2.5:7b",
		endpoints: {
			ollama: "http://127.0.0.1:11434",
			mlx_serve: "http://127.0.0.1:8080",
			rapid_mlx: "http://127.0.0.1:8081",
		},
		providers: defaultAiProviders(),
		matrix: {
			triage: {
				provider: "instant",
				model: "rule-engine",
				hint: "0 quota — deterministic focus & priority routing.",
			},
			draft: {
				provider: "ollama",
				model: "qwen2.5:7b",
				hint: "Local first; pair with Tone preset to cut prompt tokens.",
			},
			critique: {
				provider: "instant",
				model: "local-critic",
				hint: "Instant 0–100 score + 3 personas with zero API cost.",
			},
			diagram: {
				provider: "ollama",
				model: "qwen2.5:7b",
				hint: "Local D2/Mermaid generation via Ollama.",
			},
			video_script: {
				provider: "ollama",
				model: "qwen2.5:7b",
				hint: "Short 30s beat scripts via Ollama; keep beats under 2 sentences.",
			},
			log_fix: {
				provider: "agy",
				model: "default",
				hint: "Escalate only after local log-analyzer groups the error.",
			},
			research: {
				provider: "claude",
				model: "default",
				hint: "Use for multi-doc synthesis when local context overflows.",
			},
		},
		thresholds: {
			max_local_chars: 12000,
			auto_escalate_to_pro: false,
			daily_pro_calls_cap: 25,
		},
	};
}

function routingFile(vaultPath: string): string {
	return join(vaultPath, ".taku", "ai-routing.json");
}

function sanitizeProvider(
	raw: Partial<AiProviderProfile>,
	fallback?: AiProviderProfile,
): AiProviderProfile | null {
	const id = (raw.id ?? fallback?.id ?? "").trim();
	if (!id) return null;
	const kind =
		raw.kind === "builtin" ||
		raw.kind === "local-http" ||
		raw.kind === "openai-compat" ||
		raw.kind === "cli"
			? raw.kind
			: (fallback?.kind ?? "openai-compat");
	return {
		id,
		name: (typeof raw.name === "string" && raw.name.trim()) || fallback?.name || id,
		kind,
		base_url: typeof raw.base_url === "string" ? raw.base_url.trim() : (fallback?.base_url ?? ""),
		default_model:
			typeof raw.default_model === "string"
				? raw.default_model.trim()
				: (fallback?.default_model ?? "default"),
		api_key_env:
			typeof raw.api_key_env === "string"
				? raw.api_key_env.trim()
				: (fallback?.api_key_env ?? ""),
		temperature:
			typeof raw.temperature === "number" && Number.isFinite(raw.temperature)
				? Math.max(0, Math.min(2, raw.temperature))
				: (fallback?.temperature ?? 0.4),
		max_tokens:
			typeof raw.max_tokens === "number" && Number.isFinite(raw.max_tokens)
				? Math.max(0, Math.round(raw.max_tokens))
				: (fallback?.max_tokens ?? 1024),
		timeout_ms:
			typeof raw.timeout_ms === "number" && Number.isFinite(raw.timeout_ms)
				? Math.max(500, Math.round(raw.timeout_ms))
				: (fallback?.timeout_ms ?? 15000),
		enabled: typeof raw.enabled === "boolean" ? raw.enabled : (fallback?.enabled ?? true),
	};
}

function mergeProviders(
	base: AiProviderProfile[],
	incoming?: Partial<AiProviderProfile>[],
): AiProviderProfile[] {
	if (!Array.isArray(incoming) || incoming.length === 0) return base;
	const byId = new Map(base.map((p) => [p.id, p]));
	const ordered: AiProviderProfile[] = [];
	const seen = new Set<string>();

	for (const item of incoming) {
		if (!item || typeof item !== "object" || !item.id) continue;
		const existing = byId.get(item.id);
		const merged = sanitizeProvider(item, existing);
		if (merged && !seen.has(merged.id)) {
			seen.add(merged.id);
			ordered.push(merged);
		}
	}
	for (const fallback of base) {
		if (!seen.has(fallback.id)) ordered.push(fallback);
	}
	return ordered;
}

function mergePolicy(base: AiRoutingPolicy, raw: Partial<AiRoutingPolicy>): AiRoutingPolicy {
	const matrix = { ...base.matrix };
	if (raw.matrix && typeof raw.matrix === "object") {
		for (const key of Object.keys(base.matrix) as AiTaskKind[]) {
			const incoming = raw.matrix[key];
			if (incoming && typeof incoming === "object") {
				matrix[key] = {
					provider: incoming.provider ?? base.matrix[key].provider,
					model: typeof incoming.model === "string" ? incoming.model : base.matrix[key].model,
					hint: typeof incoming.hint === "string" ? incoming.hint : base.matrix[key].hint,
				};
			}
		}
	}
	const providers = mergeProviders(base.providers, raw.providers);
	// When a provider's default_model changes, sync route rows still pointing at its previous default.
	const prevDefaults = new Map(base.providers.map((p) => [p.id, p.default_model]));
	for (const prov of providers) {
		const prevDefault = prevDefaults.get(prov.id);
		if (!prevDefault || prevDefault === prov.default_model) continue;
		for (const key of Object.keys(matrix) as AiTaskKind[]) {
			const row = matrix[key];
			if (row.provider === prov.id && (!row.model.trim() || row.model === prevDefault)) {
				matrix[key] = { ...row, model: prov.default_model };
			}
		}
	}
	const ollamaProfile = providers.find((p) => p.id === "ollama");
	const mlxProfile = providers.find((p) => p.id === "mlx-serve");
	const rapidProfile = providers.find((p) => p.id === "rapid-mlx");

	return {
		active_provider: raw.active_provider ?? base.active_provider,
		active_model: typeof raw.active_model === "string" ? raw.active_model : base.active_model,
		endpoints: {
			ollama:
				raw.endpoints?.ollama?.trim() || ollamaProfile?.base_url || base.endpoints.ollama,
			mlx_serve:
				raw.endpoints?.mlx_serve?.trim() || mlxProfile?.base_url || base.endpoints.mlx_serve,
			rapid_mlx:
				raw.endpoints?.rapid_mlx?.trim() || rapidProfile?.base_url || base.endpoints.rapid_mlx,
		},
		providers,
		matrix,
		thresholds: {
			max_local_chars:
				typeof raw.thresholds?.max_local_chars === "number" &&
				Number.isFinite(raw.thresholds.max_local_chars)
					? Math.max(1000, Math.round(raw.thresholds.max_local_chars))
					: base.thresholds.max_local_chars,
			auto_escalate_to_pro:
				typeof raw.thresholds?.auto_escalate_to_pro === "boolean"
					? raw.thresholds.auto_escalate_to_pro
					: base.thresholds.auto_escalate_to_pro,
			daily_pro_calls_cap:
				typeof raw.thresholds?.daily_pro_calls_cap === "number" &&
				Number.isFinite(raw.thresholds.daily_pro_calls_cap)
					? Math.max(0, Math.round(raw.thresholds.daily_pro_calls_cap))
					: base.thresholds.daily_pro_calls_cap,
		},
	};
}

export function loadAiRouting(vaultPath: string): AiRoutingPolicy {
	const defaults = defaultAiRouting();
	const file = routingFile(vaultPath);
	if (!existsSync(file)) return defaults;
	try {
		const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<AiRoutingPolicy>;
		return mergePolicy(defaults, raw);
	} catch {
		return defaults;
	}
}

export function saveAiRouting(
	vaultPath: string,
	patch: Partial<AiRoutingPolicy>,
): AiRoutingPolicy {
	const current = loadAiRouting(vaultPath);
	const merged = mergePolicy(current, patch);
	const dir = join(vaultPath, ".taku");
	mkdirSync(dir, { recursive: true });
	writeFileSync(routingFile(vaultPath), `${JSON.stringify(merged, null, 2)}\n`, "utf8");
	return merged;
}

export function resolveRouteForTask(
	policy: AiRoutingPolicy,
	task: AiTaskKind,
	inputChars: number,
	overrideWithActive = false,
): { provider: AiProviderKind; model: string; hint: string; escalated: boolean } {
	const route = policy.matrix[task];
	const baseProvider = overrideWithActive ? policy.active_provider : route.provider;
	const baseModel = overrideWithActive ? policy.active_model : route.model;
	const matched = policy.providers.find((p) => p.id === baseProvider);
	const isLocal =
		matched?.kind === "builtin" ||
		matched?.kind === "local-http" ||
		baseProvider === "instant" ||
		baseProvider === "ollama" ||
		baseProvider === "mlx-serve" ||
		baseProvider === "rapid-mlx";

	if (
		isLocal &&
		policy.thresholds.auto_escalate_to_pro &&
		inputChars > policy.thresholds.max_local_chars
	) {
		return {
			provider: "agy",
			model: "default",
			hint: `Escalated: input (${inputChars} chars) exceeded local cap (${policy.thresholds.max_local_chars}).`,
			escalated: true,
		};
	}

	return {
		provider: baseProvider,
		model: baseModel,
		hint: route.hint,
		escalated: false,
	};
}

function buildAuthHeaders(profile: AiProviderProfile): Record<string, string> {
	const headers: Record<string, string> = { Accept: "application/json" };
	if (profile.api_key_env) {
		const token = process.env[profile.api_key_env];
		if (token) headers.Authorization = `Bearer ${token}`;
	}
	return headers;
}

function normalizeOpenAiBase(baseUrl: string): string {
	const clean = baseUrl.replace(/\/+$/, "");
	return clean.endsWith("/v1") ? clean : `${clean}/v1`;
}

async function pingEndpoint(url: string, headers?: Record<string, string>): Promise<{ ok: boolean; detail: string }> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 500);
	try {
		const res = await fetch(url, { signal: controller.signal, headers });
		return { ok: res.ok, detail: `HTTP ${res.status}` };
	} catch (err) {
		return { ok: false, detail: err instanceof Error ? err.message : "offline" };
	} finally {
		clearTimeout(timer);
	}
}

function whichBinary(name: string): string | null {
	try {
		return Bun.which(name) ?? null;
	} catch {
		return null;
	}
}

export function resolveAgyBin(): string | null {
	const envBin = process.env.TAKU_AGY_BIN?.trim();
	if (envBin) {
		const expanded = expandHome(envBin);
		if (existsSync(expanded)) return expanded;
		const found = whichBinary(expanded);
		if (found) return found;
	}
	const onPath = whichBinary("agy");
	if (onPath) return onPath;
	const localBin = join(homedir(), ".local", "bin", "agy");
	if (existsSync(localBin)) return localBin;
	return null;
}

function resolveCliBinary(id: string): string | null {
	if (id === "agy") return resolveAgyBin();
	return whichBinary(id);
}

export async function discoverProviderModels(
	profile: AiProviderProfile,
): Promise<ModelDiscoveryResult> {
	const start = Date.now();
	if (profile.kind === "builtin") {
		return {
			ok: true,
			models: [profile.default_model || "rule-engine"],
			latency_ms: Date.now() - start,
			detail: "Built-in deterministic engine",
		};
	}
	if (profile.kind === "cli") {
		const bin = resolveCliBinary(profile.id);
		return {
			ok: Boolean(bin),
			models: bin ? ["default"] : [],
			latency_ms: Date.now() - start,
			detail: bin ? `CLI found at ${bin}` : `CLI '${profile.id}' not found`,
		};
	}
	if (!profile.base_url.trim()) {
		return {
			ok: false,
			models: [],
			latency_ms: Date.now() - start,
			detail: "No base_url configured",
		};
	}
	if (profile.kind === "openai-compat" && profile.api_key_env && !process.env[profile.api_key_env]) {
		return {
			ok: false,
			models: [],
			latency_ms: Date.now() - start,
			detail: `Missing env var ${profile.api_key_env}`,
		};
	}

	const isOllama = profile.id === "ollama" || profile.base_url.includes("11434");
	const url = isOllama
		? `${profile.base_url.replace(/\/+$/, "")}/api/tags`
		: `${normalizeOpenAiBase(profile.base_url)}/models`;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 1500);
	try {
		const res = await fetch(url, {
			signal: controller.signal,
			headers: buildAuthHeaders(profile),
		});
		const latency = Date.now() - start;
		if (!res.ok) {
			return { ok: false, models: [], latency_ms: latency, detail: `HTTP ${res.status}` };
		}
		const data = (await res.json()) as {
			models?: Array<{ name?: string; id?: string }>;
			data?: Array<{ id?: string }>;
		};
		const models = isOllama
			? (data.models ?? []).map((m) => m.name || m.id || "").filter(Boolean)
			: (data.data ?? []).map((m) => m.id || "").filter(Boolean);
		return {
			ok: true,
			models: [...new Set(models)].slice(0, 50),
			latency_ms: latency,
			detail: `${models.length} model(s) discovered`,
		};
	} catch (err) {
		return {
			ok: false,
			models: [],
			latency_ms: Date.now() - start,
			detail: err instanceof Error ? err.message : "offline",
		};
	} finally {
		clearTimeout(timer);
	}
}

export async function testProviderCompletion(
	profile: AiProviderProfile,
	prompt = "Reply with OK",
	override?: { model?: string; base_url?: string },
): Promise<ProviderTestResult> {
	const start = Date.now();
	const effectiveProfile: AiProviderProfile = {
		...profile,
		default_model: override?.model?.trim() || profile.default_model,
		base_url: override?.base_url?.trim() || profile.base_url,
	};
	if (effectiveProfile.kind === "builtin") {
		return {
			ok: true,
			latency_ms: Date.now() - start,
			reply_preview: "OK (instant built-in engine)",
		};
	}
	if (effectiveProfile.kind === "cli") {
		const bin = resolveCliBinary(effectiveProfile.id);
		if (!bin) {
			return {
				ok: false,
				latency_ms: Date.now() - start,
				reply_preview: "",
				error: `CLI '${effectiveProfile.id}' not found`,
			};
		}
		try {
			if (effectiveProfile.id === "agy") {
				const timeoutMs = Math.min(effectiveProfile.timeout_ms || 15000, 15000);
				const proc = Bun.spawnSync([bin, "-p", "Reply OK"], {
					stdout: "pipe",
					stderr: "pipe",
					timeout: timeoutMs,
				});
				const stdout = new TextDecoder().decode(proc.stdout).trim();
				const stderr = new TextDecoder().decode(proc.stderr).trim();
				if (proc.signalCode || proc.exitCode !== 0) {
					return {
						ok: false,
						latency_ms: Date.now() - start,
						reply_preview: "",
						error: proc.signalCode
							? `agy timed out after ${timeoutMs}ms (${proc.signalCode})`
							: stderr || `exit ${proc.exitCode ?? 1}`,
					};
				}
				if (!stdout) {
					return {
						ok: false,
						latency_ms: Date.now() - start,
						reply_preview: "",
						error: stderr || "agy returned empty output",
					};
				}
				return {
					ok: true,
					latency_ms: Date.now() - start,
					reply_preview: stdout.slice(0, 120),
				};
			}

			const proc = Bun.spawnSync([bin, "--version"], { stdout: "pipe", stderr: "pipe" });
			const out =
				new TextDecoder().decode(proc.stdout).trim() ||
				new TextDecoder().decode(proc.stderr).trim();
			return {
				ok: proc.exitCode === 0,
				latency_ms: Date.now() - start,
				reply_preview: out.slice(0, 120) || "CLI ready",
				error: proc.exitCode === 0 ? undefined : `exit ${proc.exitCode}`,
			};
		} catch (err) {
			return {
				ok: false,
				latency_ms: Date.now() - start,
				reply_preview: "",
				error: err instanceof Error ? err.message : "CLI check failed",
			};
		}
	}
	if (!effectiveProfile.base_url.trim()) {
		return {
			ok: false,
			latency_ms: Date.now() - start,
			reply_preview: "",
			error: "No base_url configured",
		};
	}
	if (
		effectiveProfile.kind === "openai-compat" &&
		effectiveProfile.api_key_env &&
		!process.env[effectiveProfile.api_key_env]
	) {
		return {
			ok: false,
			latency_ms: Date.now() - start,
			reply_preview: "",
			error: `Missing env var ${effectiveProfile.api_key_env}`,
		};
	}

	const isOllama =
		effectiveProfile.id === "ollama" || effectiveProfile.base_url.includes("11434");
	const url = isOllama
		? `${effectiveProfile.base_url.replace(/\/+$/, "")}/api/generate`
		: `${normalizeOpenAiBase(effectiveProfile.base_url)}/chat/completions`;
	const body = isOllama
		? { model: effectiveProfile.default_model, prompt, stream: false, think: false }
		: {
				model: effectiveProfile.default_model,
				messages: [{ role: "user", content: prompt }],
				max_tokens: 16,
				temperature: 0,
			};

	const controller = new AbortController();
	const timer = setTimeout(
		() => controller.abort(),
		Math.min(effectiveProfile.timeout_ms || 8000, 8000),
	);
	try {
		const res = await fetch(url, {
			method: "POST",
			signal: controller.signal,
			headers: {
				...buildAuthHeaders(effectiveProfile),
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
		});
		const latency = Date.now() - start;
		if (!res.ok) {
			if (isOllama && res.status === 404) {
				const discovered = await discoverProviderModels(effectiveProfile);
				return {
					ok: false,
					latency_ms: latency,
					reply_preview: "",
					error: `model not installed; available: ${discovered.models.join(", ") || "none"}`,
				};
			}
			return {
				ok: false,
				latency_ms: latency,
				reply_preview: "",
				error: `HTTP ${res.status}`,
			};
		}
		const data = (await res.json()) as {
			response?: string;
			choices?: Array<{ message?: { content?: string } }>;
		};
		const reply =
			(isOllama ? data.response : data.choices?.[0]?.message?.content)?.trim() || "OK";
		return {
			ok: true,
			latency_ms: latency,
			reply_preview: reply.slice(0, 120),
		};
	} catch (err) {
		return {
			ok: false,
			latency_ms: Date.now() - start,
			reply_preview: "",
			error: err instanceof Error ? err.message : "offline",
		};
	} finally {
		clearTimeout(timer);
	}
}

export async function probeAiProviders(policy: AiRoutingPolicy): Promise<AiProbeResult[]> {
	const results: AiProbeResult[] = [];
	const httpTargets = policy.providers.filter(
		(p) => p.kind === "local-http" || (p.kind === "openai-compat" && p.enabled),
	);

	const pings = await Promise.all(
		httpTargets.map(async (p) => {
			if (!p.base_url.trim()) return { id: p.id, ok: false, detail: "No base_url" };
			if (p.kind === "openai-compat" && p.api_key_env && !process.env[p.api_key_env]) {
				return { id: p.id, ok: false, detail: `Missing ${p.api_key_env}` };
			}
			const isOllama = p.id === "ollama" || p.base_url.includes("11434");
			const url = isOllama
				? `${p.base_url.replace(/\/+$/, "")}/api/tags`
				: `${normalizeOpenAiBase(p.base_url)}/models`;
			const ping = await pingEndpoint(url, buildAuthHeaders(p));
			return { id: p.id, ok: ping.ok, detail: ping.ok ? `Reachable (${ping.detail})` : ping.detail };
		}),
	);
	const pingMap = new Map(pings.map((p) => [p.id, p]));

	for (const p of policy.providers) {
		if (p.kind === "builtin") {
			results.push({
				provider: p.id,
				available: true,
				mode: "local-builtin",
				detail: "Built-in deterministic engine (0 quota)",
			});
		} else if (p.kind === "cli") {
			const bin = resolveCliBinary(p.id);
			results.push({
				provider: p.id,
				available: Boolean(bin),
				mode: "cli",
				detail: bin ?? "CLI not found",
			});
		} else {
			const ping = pingMap.get(p.id);
			results.push({
				provider: p.id,
				available: Boolean(ping?.ok),
				mode: "http",
				detail: ping ? ping.detail : p.enabled ? "Offline" : "Disabled",
			});
		}
	}
	return results;
}
