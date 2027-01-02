import type { Database } from "bun:sqlite";
import { loadAiRouting, resolveAgyBin } from "./ai-routing.ts";
import { upsertRecord } from "./db.ts";
import { emitEvent } from "./events.ts";
import { readProjectGrounding } from "./projects.ts";
import { finishQueueJob, startQueueJob } from "./queue.ts";
import { createTask } from "./tasks.ts";
import { lintContentProse, type ProseLintResult } from "./templates.ts";
import type { ContentRecord, TakuConfig, TaskRecord } from "./types.ts";
import {
	BadRequestError,
	buildContentRecord,
	contentToVaultRecord,
	getProject,
	sanitizeSlug,
	writeContent,
} from "./vault.ts";

export type KitMood = "ship-log" | "story" | "contrarian" | "technical" | "calm" | "show-hn";

export interface GenerateKitRequest {
	thought: string;
	project?: string;
	mood?: KitMood;
	platform?: string;
	create_tasks?: boolean;
	save_draft?: boolean;
	use_ai?: boolean;
}

export interface GenerateKitResponse {
	title: string;
	platform: string;
	mood: KitMood;
	project: string;
	body: string;
	tags: string[];
	suggested_tasks: Array<{
		title: string;
		status: "todo";
		project: string;
		tags: string[];
		priority: "medium";
	}>;
	created_tasks: TaskRecord[];
	saved_draft?: ContentRecord;
	lint: ProseLintResult;
	used_ai: boolean;
}

const VALID_MOODS = new Set<KitMood>([
	"ship-log",
	"story",
	"contrarian",
	"technical",
	"calm",
	"show-hn",
]);

function cleanThought(raw: string): string {
	return raw.trim().replace(/\s+/g, " ");
}

function buildHumanizedDraft(
	thought: string,
	mood: KitMood,
	projectName: string,
	projectSummary: string,
): { title: string; body: string; tags: string[]; tasks: string[] } {
	const core = cleanThought(thought);
	const subject = projectName || "the studio";
	const shortTitle = core.length > 64 ? `${core.slice(0, 61).trim()}...` : core;

	if (mood === "ship-log") {
		const shipCore = core.replace(/^shipped(?:\s+today)?[:\s-]+/i, "").trim() || core;
		const shipShort = shipCore.length > 64 ? `${shipCore.slice(0, 61).trim()}...` : shipCore;
		return {
			title: projectName ? `${projectName}: ${shipShort}` : `Shipped: ${shipShort}`,
			body: [
				`Shipped today in ${subject}: ${shipCore}.`,
				projectSummary ? `\nContext: ${projectSummary}` : "",
				`\nWhat changed:\n- Kept the change small and verifiable.\n- Verified behavior locally before marking done.`,
				`\nHonest limit: still watching edge cases in daily use before locking the API.`,
			]
				.filter(Boolean)
				.join("\n"),
			tags: ["ship-log", "engineering", ...(projectName ? [sanitizeSlug(projectName)] : [])],
			tasks: [
				`Capture a 15s GIF or screenshot of: ${shipShort}`,
				`Verify edge cases and update docs for ${subject}`,
			],
		};
	}

	if (mood === "story") {
		return {
			title: shortTitle,
			body: [
				`This started with a small annoyance: ${core}.`,
				`\nFor weeks I worked around it manually instead of fixing the root cause. Today I finally stripped out the friction in ${subject}.`,
				projectSummary ? `\n(${projectName}: ${projectSummary})` : "",
				`\nThe takeaway is simple: fix the workflow you hit ten times a day before building anything flashy.`,
			]
				.filter(Boolean)
				.join("\n"),
			tags: ["build-in-public", "story", ...(projectName ? [sanitizeSlug(projectName)] : [])],
			tasks: [
				`Add one concrete before/after screenshot for "${shortTitle}"`,
				`Review draft fold line (<210 chars) before posting`,
			],
		};
	}

	if (mood === "contrarian") {
		return {
			title: `Unpopular take: ${shortTitle}`,
			body: [
				`Most teams overcomplicate this: ${core}.`,
				`\nIn ${subject}, removing moving parts beat adding another abstraction layer.`,
				`\nPlain files, fast local checks, and clear boundaries outlast heavyweight stacks every time.`,
				`\nWhere this breaks down: if you need multi-region real-time collaboration on day one, you will pay the distributed tax anyway.`,
			].join("\n"),
			tags: ["opinion", "architecture", ...(projectName ? [sanitizeSlug(projectName)] : [])],
			tasks: [
				`Add one real benchmark or metric from ${subject} to back the claim`,
				`Proofread tone so it stays grounded, not preachy`,
			],
		};
	}

	if (mood === "technical") {
		return {
			title: `Architecture note: ${shortTitle}`,
			body: [
				`## Problem\n${core}.`,
				`\n## Approach in ${subject}\n${projectSummary || "Keep data local-first with deterministic verification and minimal runtime dependencies."}`,
				`\n## Trade-offs\n- Fast local startup and zero external lock-in.\n- Explicit boundaries between local execution and external publishing.`,
			].join("\n"),
			tags: ["architecture", "deep-dive", ...(projectName ? [sanitizeSlug(projectName)] : [])],
			tasks: [
				`Attach a clean diagram or code card in Visual Lab for ${subject}`,
				`Link the exact commit or PR in the final post`,
			],
		};
	}

	if (mood === "show-hn") {
		return {
			title: `Show HN: ${projectName || shortTitle} – ${projectSummary || shortTitle}`,
			body: [
				`Hi HN — I built ${subject} to solve a specific problem: ${core}.`,
				projectSummary ? `\nWhat it is: ${projectSummary}` : "",
				`\nHow it works:\n- Runs 100% locally with plain files.\n- Zero mandatory cloud database or API key required.`,
				`\nKnown limits & what I would love feedback on:\n- Which workflow friction points still feel rough?`,
			]
				.filter(Boolean)
				.join("\n"),
			tags: ["show-hn", "oss", ...(projectName ? [sanitizeSlug(projectName)] : [])],
			tasks: [
				`Record a silent 30s GIF demo for README & Show HN`,
				`Double-check README install steps on a clean clone`,
			],
		};
	}

	// calm
	return {
		title: shortTitle,
		body: [
			`${core}.`,
			`\nWorking quietly on ${subject} — keeping the interface calm, local-first, and free of noise.`,
			`\nNext small step: test it in real daily work and trim anything that gets in the way.`,
		].join("\n"),
		tags: ["calm", "notes", ...(projectName ? [sanitizeSlug(projectName)] : [])],
		tasks: [`Test "${shortTitle}" in a real daily session`],
	};
}

export async function generateMoodKit(
	config: TakuConfig,
	db: Database,
	req: GenerateKitRequest,
): Promise<GenerateKitResponse> {
	const thought = req.thought?.trim();
	if (!thought) {
		throw new BadRequestError("thought is required");
	}
	const mood: KitMood = req.mood && VALID_MOODS.has(req.mood) ? req.mood : "ship-log";
	const projectSlug = req.project?.trim() ?? "";
	const projectRec = projectSlug ? getProject(config.vaultPath, projectSlug) : null;
	// Scope project context strictly: only inject summary when the caller explicitly tagged this project.
	const scopedProjectTitle = projectSlug ? projectRec?.title || projectSlug : "";
	const scopedProjectSummary = projectSlug ? projectRec?.summary || "" : "";
	const defaultPlatform = mood === "show-hn" ? "reddit" : mood === "technical" ? "blog" : "linkedin";
	const platform = req.platform?.trim() ? sanitizeSlug(req.platform) : defaultPlatform;

	const job = startQueueJob({
		kind: "ai",
		title: `Generate ${mood} kit`,
		project: projectSlug || undefined,
		detail: thought.slice(0, 60),
	});

	const built = buildHumanizedDraft(thought, mood, scopedProjectTitle, scopedProjectSummary);

	let body = built.body;
	let usedAi = false;

	const policy = loadAiRouting(config.vaultPath);
	const shouldUseAi =
		req.use_ai === false
			? false
			: req.use_ai === true || policy.active_provider !== "instant";

	if (shouldUseAi) {
		const chosenProvider =
			policy.active_provider !== "instant"
				? policy.active_provider
				: policy.matrix.draft.provider;
		const grounding = projectSlug ? readProjectGrounding(config.vaultPath, projectSlug) : "";
		const promptParts = [
			`Rewrite this ${mood} post for ${platform} in crisp, active human voice (zero AI clichés like delve/seamless/game-changer, no fabricated metrics).`,
			`Keep it under 180 words and preserve all facts.`,
		];
		if (grounding) {
			promptParts.push(`\nProject Grounding (${projectSlug}):\n${grounding}`);
		}
		promptParts.push(`\nDraft to rewrite:\n${built.body}`);
		const prompt = promptParts.join("\n");

		if (chosenProvider === "agy") {
			const agyBin = resolveAgyBin();
			if (agyBin) {
				try {
					const proc = Bun.spawnSync(
						[
							agyBin,
							"-p",
							prompt,
							"--output-format",
							"text",
							"--disable-slash-commands",
							"--effort",
							"low",
						],
						{ stdout: "pipe", stderr: "pipe", timeout: 25_000 },
					);
					const out = new TextDecoder().decode(proc.stdout).trim();
					if (proc.exitCode === 0 && out) {
						body = out;
						usedAi = true;
					}
				} catch {
					// Fall back cleanly to deterministic Humanizer output.
				}
			}
		} else if (chosenProvider === "ollama") {
			const ollamaProfile = policy.providers.find((p) => p.id === "ollama");
			const baseUrl = (
				ollamaProfile?.base_url ||
				policy.endpoints.ollama ||
				"http://127.0.0.1:11434"
			).replace(/\/+$/, "");
			const model =
				policy.matrix.draft.model?.trim() ||
				ollamaProfile?.default_model ||
				"qwen2.5:7b";
			const timeoutMs = Math.min(ollamaProfile?.timeout_ms || 12_000, 12_000);
			try {
				const res = await fetch(`${baseUrl}/api/generate`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ model, prompt, stream: false, think: false }),
					signal: AbortSignal.timeout(timeoutMs),
				});
				if (res.ok) {
					const data = (await res.json()) as { response?: string };
					const out = data.response?.trim();
					if (out) {
						body = out;
						usedAi = true;
					}
				}
			} catch {
				// Fall back cleanly to deterministic Humanizer output.
			}
		}
	}

	const suggested_tasks = built.tasks.map((title) => ({
		title,
		status: "todo" as const,
		project: projectSlug,
		tags: built.tags,
		priority: "medium" as const,
	}));

	const created_tasks: TaskRecord[] = [];
	if (req.create_tasks) {
		for (const t of suggested_tasks) {
			created_tasks.push(createTask(config.vaultPath, t));
		}
		if (created_tasks.length > 0) {
			emitEvent("vault.changed", { event: "tasks_created", count: created_tasks.length });
		}
	}

	let saved_draft: ContentRecord | undefined;
	if (req.save_draft) {
		const rec = buildContentRecord("", {
			title: built.title,
			platform,
			status: "draft",
			project: projectSlug,
			body,
		});
		writeContent(config.vaultPath, rec);
		upsertRecord(db, contentToVaultRecord(rec));
		saved_draft = rec;
		emitEvent("vault.changed", { event: "upsert", path: rec.path });
	}

	const lint = lintContentProse(body, built.title, platform);
	finishQueueJob(job.id, `${mood} (${usedAi ? "pro" : "0-quota humanizer"})`);

	return {
		title: built.title,
		platform,
		mood,
		project: projectSlug,
		body,
		tags: built.tags,
		suggested_tasks,
		created_tasks,
		...(saved_draft ? { saved_draft } : {}),
		lint,
		used_ai: usedAi,
	};
}
