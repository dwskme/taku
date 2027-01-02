import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type AiProviderKind =
	| "instant"
	| "ollama"
	| "mlx-serve"
	| "rapid-mlx"
	| "agy"
	| "claude"
	| "codex"
	| "openai-compat";

export type AiTaskKind =
	| "triage"
	| "draft"
	| "critique"
	| "diagram"
	| "video_script"
	| "log_fix"
	| "research";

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
	matrix: Record<AiTaskKind, AiTaskRoute>;
	thresholds: AiThresholds;
}

export interface AiProbeResult {
	provider: AiProviderKind;
	available: boolean;
	mode: "local-builtin" | "http" | "cli";
	detail: string;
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
				provider: "mlx-serve",
				model: "qwen2.5-coder:7b",
				hint: "Fast Apple Silicon code/D2/Mermaid generation.",
			},
			video_script: {
				provider: "rapid-mlx",
				model: "qwen2.5:7b",
				hint: "Short 30s beat scripts; keep beats under 2 sentences.",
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
	return {
		active_provider: raw.active_provider ?? base.active_provider,
		active_model: typeof raw.active_model === "string" ? raw.active_model : base.active_model,
		endpoints: {
			ollama: raw.endpoints?.ollama?.trim() || base.endpoints.ollama,
			mlx_serve: raw.endpoints?.mlx_serve?.trim() || base.endpoints.mlx_serve,
			rapid_mlx: raw.endpoints?.rapid_mlx?.trim() || base.endpoints.rapid_mlx,
		},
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
	const isLocal =
		baseProvider === "instant" ||
		baseProvider === "ollama" ||
		baseProvider === "mlx-serve" ||
		baseProvider === "rapid-mlx";

	if (isLocal && policy.thresholds.auto_escalate_to_pro && inputChars > policy.thresholds.max_local_chars) {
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

async function pingEndpoint(url: string): Promise<{ ok: boolean; detail: string }> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 500);
	try {
		const res = await fetch(url, { signal: controller.signal });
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

export async function probeAiProviders(policy: AiRoutingPolicy): Promise<AiProbeResult[]> {
	const [ollamaPing, mlxPing, rapidPing] = await Promise.all([
		pingEndpoint(`${policy.endpoints.ollama.replace(/\/$/, "")}/api/tags`),
		pingEndpoint(`${policy.endpoints.mlx_serve.replace(/\/$/, "")}/v1/models`),
		pingEndpoint(`${policy.endpoints.rapid_mlx.replace(/\/$/, "")}/v1/models`),
	]);

	const agyPath = whichBinary("agy");
	const claudePath = whichBinary("claude");
	const codexPath = whichBinary("codex");
	const ollamaBin = whichBinary("ollama");

	return [
		{
			provider: "instant",
			available: true,
			mode: "local-builtin",
			detail: "Built-in deterministic engine (0 quota)",
		},
		{
			provider: "ollama",
			available: ollamaPing.ok,
			mode: "http",
			detail: ollamaPing.ok
				? `Reachable (${ollamaPing.detail})`
				: ollamaBin
					? "Binary found; server offline"
					: "Server offline",
		},
		{
			provider: "mlx-serve",
			available: mlxPing.ok,
			mode: "http",
			detail: mlxPing.ok ? `Reachable (${mlxPing.detail})` : "Offline (start mlx-serve on :8080)",
		},
		{
			provider: "rapid-mlx",
			available: rapidPing.ok,
			mode: "http",
			detail: rapidPing.ok ? `Reachable (${rapidPing.detail})` : "Offline (start rapid-mlx on :8081)",
		},
		{
			provider: "agy",
			available: Boolean(agyPath),
			mode: "cli",
			detail: agyPath ?? "CLI not found in PATH",
		},
		{
			provider: "claude",
			available: Boolean(claudePath),
			mode: "cli",
			detail: claudePath ?? "CLI not found in PATH",
		},
		{
			provider: "codex",
			available: Boolean(codexPath),
			mode: "cli",
			detail: codexPath ?? "CLI not found in PATH",
		},
	];
}
