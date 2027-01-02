import type { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { readDailyBrief, updateDailyFocus } from "./adapters.ts";
import { loadAiRouting } from "./ai-routing.ts";
import { emitEvent } from "./events.ts";
import { listDecisions } from "./labs.ts";
import { logEvent, readLogs } from "./logger.ts";
import { readProjectGrounding } from "./projects.ts";
import {
	failQueueJob,
	finishQueueJob,
	registerJobCancel,
	startQueueJob,
} from "./queue.ts";
import { scanDevRoots, upsertScannedProject } from "./radar.ts";
import { isProjectIgnored, loadIgnoredRepos } from "./radar-prefs.ts";
import { createTask, listTasks } from "./tasks.ts";
import type { TakuConfig } from "./types.ts";
import { listContent, listProjects } from "./vault.ts";

export interface VaultSnapshot {
	contentPaths: Set<string>;
	focusSignature: string;
	taskIds: Set<string>;
	decisionPaths: Set<string>;
}

export interface VerifiedToolResult {
	name: string;
	icon: string;
	status: "verified_done" | "no_op" | "failed";
	summary: string;
	artifact_path?: string;
}

export function verifyPlannedToolEffects(
	planned: Array<{ name: string; icon: string; summary: string }>,
	before: VaultSnapshot,
	after: VaultSnapshot,
	exitCode: number,
): VerifiedToolResult[] {
	return planned.map((tool) => {
		if (exitCode !== 0 && tool.name !== "content_create" && tool.name !== "focus_manage" && tool.name !== "task_manage" && tool.name !== "decision_create") {
			return {
				name: tool.name,
				icon: tool.icon,
				status: "failed",
				summary: `Exited with code ${exitCode}`,
			};
		}
		if (tool.name === "content_create") {
			const created = [...after.contentPaths].find((p) => !before.contentPaths.has(p));
			return created
				? {
						name: tool.name,
						icon: tool.icon,
						status: "verified_done",
						summary: `Verified ${created}`,
						artifact_path: created,
					}
				: {
						name: tool.name,
						icon: tool.icon,
						status: "no_op",
						summary: "No draft file created on disk",
					};
		}
		if (tool.name === "focus_manage") {
			return after.focusSignature !== before.focusSignature
				? {
						name: tool.name,
						icon: tool.icon,
						status: "verified_done",
						summary: "Verified daily/backlog.md update",
						artifact_path: "daily/backlog.md",
					}
				: {
						name: tool.name,
						icon: tool.icon,
						status: "no_op",
						summary: "No focus change detected on disk",
					};
		}
		if (tool.name === "task_manage") {
			const created = [...after.taskIds].find((id) => !before.taskIds.has(id));
			return created
				? {
						name: tool.name,
						icon: tool.icon,
						status: "verified_done",
						summary: `Verified task ${created}`,
						artifact_path: "boards/tasks.md",
					}
				: {
						name: tool.name,
						icon: tool.icon,
						status: "no_op",
						summary: "No task change detected on disk",
					};
		}
		if (tool.name === "decision_create") {
			const created = [...after.decisionPaths].find((p) => !before.decisionPaths.has(p));
			return created
				? {
						name: tool.name,
						icon: tool.icon,
						status: "verified_done",
						summary: `Verified ${created}`,
						artifact_path: created,
					}
				: {
						name: tool.name,
						icon: tool.icon,
						status: "no_op",
						summary: "No ADR file created on disk",
					};
		}
		return {
			name: tool.name,
			icon: tool.icon,
			status: exitCode === 0 ? "verified_done" : "failed",
			summary: tool.summary,
		};
	});
}

export function ensureNonEmptyReply(
	fullText: string,
	verifiedArtifacts: string[],
	exitCode: number,
): string {
	if (fullText.trim()) return fullText;
	if (verifiedArtifacts.length > 0) {
		return `Completed (exit code ${exitCode}). Verified disk updates: ${verifiedArtifacts.map((p) => `\`${p}\``).join(", ")}.`;
	}
	return `Completed with exit code ${exitCode} (no text output or disk changes detected).`;
}

function captureVaultSnapshot(config: TakuConfig, db: Database): VaultSnapshot {
	let contentPaths = new Set<string>();
	let taskIds = new Set<string>();
	let decisionPaths = new Set<string>();
	let focusSignature = "[]";
	try {
		contentPaths = new Set(listContent(config.vaultPath).map((c) => c.path));
	} catch {}
	try {
		focusSignature = JSON.stringify(readDailyBrief(config, db).backlog_items);
	} catch {}
	try {
		taskIds = new Set(listTasks(config.vaultPath).map((t) => t.id));
	} catch {}
	try {
		decisionPaths = new Set(listDecisions(config.vaultPath).map((d) => d.path));
	} catch {}
	return { contentPaths, focusSignature, taskIds, decisionPaths };
}

export interface AiPromptRequest {
	prompt: string;
	context?: string;
	project?: string;
	mode?: "ask" | "draft" | "brief" | "review";
	tier?: "auto" | "instant" | "local" | "pro";
	model?: string;
	ollama_model?: string;
	effort?: "none" | "low" | "medium" | "high" | "xhigh" | "max";
}

interface InstantMatch {
	tool: string;
	icon: string;
	summary: string;
	run: () => string;
}

function matchInstantCommand(
	prompt: string,
	config: TakuConfig,
	db: Database,
): InstantMatch | null {
	const trimmed = prompt.trim();
	const lower = trimmed.toLowerCase();

	const taskMatch = trimmed.match(/^(?:add|create|new)\s+task\s*:?\s+(.+)$/i);
	if (taskMatch && taskMatch[1].trim()) {
		const rawTitle = taskMatch[1].trim();
		const projMatch = rawTitle.match(/@([a-z0-9_-]+)/i);
		const project = projMatch ? projMatch[1] : "";
		const title = rawTitle.replace(/@[a-z0-9_-]+/gi, "").trim() || rawTitle;
		return {
			tool: "task_manage",
			icon: "kanban",
			summary: `Created task "${title}"`,
			run: () => {
				const task = createTask(config.vaultPath, { title, project, status: "todo" });
				emitEvent("vault.changed", { event: "task_created", id: task.id });
				return `Added task **${task.title}** (${task.id}) to **To Do**${task.project ? ` under \`${task.project}\`` : ""}.`;
			},
		};
	}

	const focusMatch = trimmed.match(/^(?:add|new)\s+focus\s*:?\s+(.+)$/i);
	if (focusMatch && focusMatch[1].trim()) {
		const text = focusMatch[1].trim();
		return {
			tool: "focus_manage",
			icon: "check-square",
			summary: `Added focus "${text}"`,
			run: () => {
				const brief = updateDailyFocus(config, db, { text });
				emitEvent("vault.changed", { event: "focus", path: "daily/backlog.md" });
				return `Added focus item **${text}** to \`daily/backlog.md\` (${brief.backlog_items.length} total items).`;
			},
		};
	}

	if (/^(?:scan\s+repos?|scan\s+radar|refresh\s+radar)$/i.test(lower)) {
		return {
			tool: "projects_scan",
			icon: "radar",
			summary: "Scanned local dev_roots",
			run: () => {
				const ignored = new Set(loadIgnoredRepos(config.vaultPath));
				const repos = scanDevRoots(config.devRoots, config.ignoreDirs).filter(
					(repo) => !isProjectIgnored(ignored, repo),
				);
				for (const repo of repos) {
					try {
						upsertScannedProject(config.vaultPath, db, repo);
					} catch {}
				}
				emitEvent("vault.changed", { event: "radar_scan", scanned: repos.length });
				const names = repos.slice(0, 8).map((r) => `- \`${r.slug}\` (${r.tech.join(", ") || "repo"})`).join("\n");
				return `Scanned **${repos.length}** repositories across configured \`dev_roots\`.\n${names}`;
			},
		};
	}

	if (/^(?:show|list|check)\s+(?:errors?|logs?|recent\s+errors?)$/i.test(lower)) {
		return {
			tool: "logs_inspect",
			icon: "alert-triangle",
			summary: "Read filtered error/warn logs",
			run: () => {
				const { entries, error_count, warn_count } = readLogs(config.vaultPath, {
					levels: ["error", "warn"],
					limit: 12,
				});
				if (entries.length === 0) {
					return `Zero errors or warnings recorded in \`.taku/taku.log.jsonl\`.`;
				}
				const lines = entries
					.map((e) => `- **[${e.level.toUpperCase()}]** \`${e.source}/${e.task}\`: ${e.msg}`)
					.join("\n");
				return `Found **${error_count}** errors and **${warn_count}** warnings:\n\n${lines}`;
			},
		};
	}

	if (/^(?:list|show)\s+(?:drafts?|content)$/i.test(lower)) {
		return {
			tool: "content_list",
			icon: "file-text",
			summary: "Listed vault content drafts",
			run: () => {
				const items = listContent(config.vaultPath);
				if (items.length === 0) return "No content drafts found in `content/`.";
				const lines = items
					.slice(0, 15)
					.map((c) => `- **${c.title}** (\`${c.platform}\` / ${c.status})`)
					.join("\n");
				return `Found **${items.length}** content items:\n\n${lines}`;
			},
		};
	}

	if (
		/^(?:daily\s+brief|today'?s?\s+focus|show\s+focus|list\s+(?:my\s+)?(?:active\s+)?focus(?:\s+items?)?|my\s+active\s+focus)$/i.test(
			lower,
		)
	) {
		return {
			tool: "daily_brief",
			icon: "sun",
			summary: "Loaded today's brief",
			run: () => {
				const brief = readDailyBrief(config, db);
				const items = brief.backlog_items
					.map((i) => `- [${i.done ? "x" : " "}] ${i.text}`)
					.join("\n");
				return `**Daily Brief (${brief.date})** — ${brief.pending_approvals} pending site approvals\n\n${items || "No focus items yet."}`;
			},
		};
	}

	return null;
}

function inferPlannedTools(prompt: string): Array<{ name: string; icon: string; summary: string }> {
	const p = prompt.toLowerCase();
	const tools: Array<{ name: string; icon: string; summary: string }> = [];
	if (/\b(github|issue|repo|topic|star)\b/.test(p)) {
		tools.push({ name: "gh_issue_manage", icon: "git-pull-request", summary: "GitHub CLI actions" });
	}
	if (/\b(task|kanban|board|todo|backlog)\b/.test(p)) {
		tools.push({ name: "task_manage", icon: "kanban", summary: "Kanban task board" });
	}
	if (/\b(focus|today|daily|brief|plan)\b/.test(p)) {
		tools.push({ name: "focus_manage", icon: "check-square", summary: "Daily focus checklist" });
	}
	if (/\b(draft|post|linkedin|thread|blog|reddit|write)\b/.test(p)) {
		tools.push({ name: "content_create", icon: "pen-line", summary: "Content studio draft" });
	}
	if (/\b(search|find|note|library|vault)\b/.test(p)) {
		tools.push({ name: "vault_search", icon: "search", summary: "SQLite FTS5 vault search" });
	}
	if (tools.length === 0) {
		tools.push({ name: "taku_autopilot", icon: "sparkles", summary: "Antigravity Pro operator" });
	}
	return tools.slice(0, 3);
}

function resolveGroundedSlug(vaultPath: string, req: AiPromptRequest): string {
	const explicit = req.project?.trim();
	if (explicit && /^[A-Za-z0-9_-]+$/.test(explicit)) return explicit;
	const ctx = req.context?.trim();
	if (!ctx) return "";
	try {
		const projects = listProjects(vaultPath);
		const byExact = projects.find((p) => p.slug.toLowerCase() === ctx.toLowerCase());
		if (byExact) return byExact.slug;
		const match = ctx.match(/(?:project|slug|repo)\s*[:=]\s*["'`]?([A-Za-z0-9_-]+)/i);
		if (match?.[1]) {
			const byMatch = projects.find((p) => p.slug.toLowerCase() === match[1].toLowerCase());
			if (byMatch) return byMatch.slug;
		}
	} catch {}
	return "";
}

function buildCompactPrompt(req: AiPromptRequest, config: TakuConfig): string {
	const mode = req.mode ?? "ask";
	const instructions = [
		"You are Taku's autonomous Fast Autopilot studio operator running via Antigravity Pro (zero-API-key local bridge).",
		`Vault root: ${config.vaultPath}`,
		"Capabilities: decide which Taku MCP tools to invoke (`vault_search`, `vault_read`, `vault_write`, `vault_delete`, `focus_manage`, `task_manage`, `content_list`, `content_create`, `content_delete`, `content_publish_site`, `projects_scan`, `daily_brief`, `kiroku_status`, `decision_create`, `media_list`, `gh_repo_view`, `gh_repo_edit`, `gh_issue_manage`) and execute local vault, focus, Kanban task, draft, decision, and GitHub repo/issue changes immediately.",
		"Safety Gate: ONLY publishing to samirkc.dev (`content_publish_site`) requires human approval via `pending_approvals`. Never fabricate metrics.",
		"Response style: concise, active voice, zero AI fluff; list exact actions taken and any follow-up.",
		`Mode: ${mode}`,
	].join("\n");

	const parts = [`[Taku System]\n${instructions}`];
	const slug = resolveGroundedSlug(config.vaultPath, req);
	if (slug) {
		try {
			const grounding = readProjectGrounding(config.vaultPath, slug);
			if (grounding) {
				parts.push(`[Project Grounding: ${slug}]\n${grounding}`);
			}
		} catch {}
	}
	if (req.context?.trim()) {
		parts.push(`[Context]\n${req.context.trim()}`);
	}
	parts.push(`[Request]\n${req.prompt.trim()}`);
	return parts.join("\n\n");
}

export async function handleAiPrompt(
	c: Context,
	config: TakuConfig,
	db: Database,
): Promise<Response> {
	let body: AiPromptRequest;
	try {
		body = (await c.req.json()) as AiPromptRequest;
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	if (!body?.prompt || typeof body.prompt !== "string" || !body.prompt.trim()) {
		return c.json({ error: "prompt is required" }, 400);
	}

	const tier = body.tier ?? "auto";
	const mode = body.mode ?? "ask";

	// Tier 1: Instant deterministic local execution (0 Pro quota, <5ms).
	const instantMatch =
		tier === "instant" || tier === "auto" ? matchInstantCommand(body.prompt, config, db) : null;

	if (instantMatch) {
		const qJob = startQueueJob({
			kind: "ai",
			title: `Instant: ${instantMatch.tool}`,
			detail: body.prompt.slice(0, 60),
		});
		return streamSSE(c, async (stream) => {
			await stream.writeSSE({
				event: "start",
				data: JSON.stringify({
					engine: "instant",
					tier: "instant",
					mode,
					request_id: qJob.request_id,
				}),
			});
			await stream.writeSSE({
				event: "tool",
				data: JSON.stringify({
					name: instantMatch.tool,
					icon: instantMatch.icon,
					status: "running",
					summary: instantMatch.summary,
					request_id: qJob.request_id,
				}),
			});
			try {
				const text = instantMatch.run();
				const artifactPath =
					instantMatch.tool === "focus_manage"
						? "daily/backlog.md"
						: instantMatch.tool === "task_manage"
							? "boards/tasks.md"
							: undefined;
				finishQueueJob(qJob.id, instantMatch.summary, {
					artifact_path: artifactPath,
					exit_code: 0,
				});
				await stream.writeSSE({
					event: "tool",
					data: JSON.stringify({
						name: instantMatch.tool,
						icon: instantMatch.icon,
						status: "verified_done",
						summary: instantMatch.summary,
						...(artifactPath ? { artifact_path: artifactPath } : {}),
						request_id: qJob.request_id,
					}),
				});
				await stream.writeSSE({
					event: "chunk",
					data: JSON.stringify({ text }),
				});
				await stream.writeSSE({
					event: "done",
					data: JSON.stringify({
						ok: true,
						tier: "instant",
						exitCode: 0,
						request_id: qJob.request_id,
						text,
					}),
				});
			} catch (e) {
				const errMsg = (e as Error).message || "Instant command failed";
				failQueueJob(qJob.id, errMsg);
				logEvent(config.vaultPath, {
					level: "error",
					source: "ai",
					task: `instant:${instantMatch.tool}`,
					msg: errMsg,
					error: errMsg,
				});
				await stream.writeSSE({
					event: "error",
					data: JSON.stringify({ error: errMsg, exitCode: 1 }),
				});
			}
		});
	}

	if (tier === "instant") {
		return streamSSE(c, async (stream) => {
			await stream.writeSSE({
				event: "start",
				data: JSON.stringify({ engine: "instant", tier: "instant", mode }),
			});
			const helpText =
				"No instant command matched. Supported 0-quota commands: `add task <title>`, `add focus <text>`, `scan repos`, `show errors`, `list drafts`, `daily brief`. Switch tier to **Auto**, **Local Ollama**, or **Antigravity Pro** for open-ended reasoning.";
			await stream.writeSSE({
				event: "chunk",
				data: JSON.stringify({ text: helpText }),
			});
			await stream.writeSSE({
				event: "done",
				data: JSON.stringify({ ok: true, tier: "instant", exitCode: 0, text: helpText }),
			});
		});
	}

	// Tier 2: Optional local Ollama (http://127.0.0.1:11434/api/generate, 0 Pro quota).
	if (tier === "local") {
		const routing = loadAiRouting(config.vaultPath);
		const ollamaProfile = routing.providers.find((p) => p.id === "ollama");
		const ollamaBase = (ollamaProfile?.base_url || "http://127.0.0.1:11434").replace(/\/+$/, "");
		const ollamaUrl = process.env.TAKU_OLLAMA_URL || `${ollamaBase}/api/generate`;
		const ollamaModel =
			body.ollama_model?.trim() ||
			process.env.TAKU_OLLAMA_MODEL ||
			ollamaProfile?.default_model ||
			"qwen2.5:7b";

		return streamSSE(c, async (stream) => {
			await stream.writeSSE({
				event: "start",
				data: JSON.stringify({ engine: "ollama", tier: "local", model: ollamaModel, mode }),
			});
			await stream.writeSSE({
				event: "tool",
				data: JSON.stringify({
					name: "ollama_local",
					icon: "cpu",
					status: "running",
					summary: `Local ${ollamaModel} (0 quota)`,
				}),
			});

			const ac = new AbortController();
			const timeoutMs = Math.max(ollamaProfile?.timeout_ms || 30_000, 30_000);
			let timedOut = false;
			let stallTimer = setTimeout(() => {
				timedOut = true;
				ac.abort();
			}, timeoutMs);
			const resetStallTimer = () => {
				clearTimeout(stallTimer);
				stallTimer = setTimeout(() => {
					timedOut = true;
					ac.abort();
				}, timeoutMs);
			};
			stream.onAbort(() => {
				clearTimeout(stallTimer);
				ac.abort();
			});

			try {
				const res = await fetch(ollamaUrl, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						model: ollamaModel,
						prompt: buildCompactPrompt(body, config),
						stream: true,
						// Disable hidden reasoning loops on thinking models (e.g. qwen3.5:4b) so responses stream immediately.
						think: false,
					}),
					signal: ac.signal,
				});

				if (!res.ok || !res.body) {
					const errText = `Ollama returned ${res.status}. Start Ollama (\`ollama serve\`) and pull \`${ollamaModel}\`, or switch to Antigravity Pro.`;
					logEvent(config.vaultPath, {
						level: "warn",
						source: "ai",
						task: "ollama_local",
						msg: errText,
					});
					await stream.writeSSE({
						event: "error",
						data: JSON.stringify({ error: errText, exitCode: 1 }),
					});
					return;
				}

				const reader = res.body.getReader();
				const decoder = new TextDecoder();
				let buf = "";
				let fullText = "";

				let streamDone = false;
				while (!streamDone) {
					const { done, value } = await reader.read();
					if (done) break;
					resetStallTimer();
					buf += decoder.decode(value, { stream: true });
					const lines = buf.split("\n");
					buf = lines.pop() ?? "";
					for (const line of lines) {
						if (!line.trim()) continue;
						try {
							const parsed = JSON.parse(line) as {
								response?: string;
								done?: boolean;
								error?: string;
							};
							if (parsed.error) {
								throw new Error(parsed.error);
							}
							if (parsed.response) {
								fullText += parsed.response;
								await stream.writeSSE({
									event: "chunk",
									data: JSON.stringify({ text: parsed.response }),
								});
							}
							if (parsed.done) {
								streamDone = true;
								break;
							}
						} catch (parseErr) {
							if (parseErr instanceof Error && !(parseErr instanceof SyntaxError)) {
								throw parseErr;
							}
						}
					}
				}
				clearTimeout(stallTimer);
				reader.cancel().catch(() => {});

				await stream.writeSSE({
					event: "tool",
					data: JSON.stringify({
						name: "ollama_local",
						icon: "cpu",
						status: "done",
						summary: `Local ${ollamaModel} complete`,
					}),
				});
				await stream.writeSSE({
					event: "done",
					data: JSON.stringify({ ok: true, tier: "local", exitCode: 0, text: fullText }),
				});
			} catch (e) {
				clearTimeout(stallTimer);
				const errMsg = timedOut
					? `Local Ollama (${ollamaModel}) timed out after ${Math.round(timeoutMs / 1000)}s.`
					: `Local Ollama unreachable at ${ollamaUrl}. Start Ollama (\`ollama serve\`) or switch tier to Antigravity Pro.`;
				logEvent(config.vaultPath, {
					level: "warn",
					source: "ai",
					task: "ollama_local",
					msg: errMsg,
					error: (e as Error).message,
				});
				await stream.writeSSE({
					event: "error",
					data: JSON.stringify({ error: errMsg, exitCode: 1 }),
				});
			}
		});
	}

	// Tier 3: Antigravity Pro via `agy -p` (cached Pro login, default --effort low to conserve quota).
	if (!existsSync(config.agyBin)) {
		const errMsg = `Antigravity CLI not found at ${config.agyBin}. Set TAKU_AGY_BIN or install agy.`;
		logEvent(config.vaultPath, {
			level: "error",
			source: "ai",
			task: "agy_pro",
			msg: errMsg,
		});
		return c.json({ error: errMsg }, 503);
	}

	const effort =
		body.effort && ["none", "low", "medium", "high", "xhigh", "max"].includes(body.effort)
			? body.effort
			: "low";
	const fullPrompt = buildCompactPrompt(body, config);
	const args = [
		"-p",
		fullPrompt,
		"--output-format",
		"text",
		"--disable-slash-commands",
		"--effort",
		effort,
	];
	if (body.model && /^[A-Za-z0-9._:/-]+$/.test(body.model)) {
		args.push("--model", body.model);
	}

	const plannedTools = inferPlannedTools(body.prompt);
	const proJob = startQueueJob({
		kind: "ai",
		title: `Antigravity Pro (${effort})`,
		detail: body.prompt.slice(0, 60),
	});

	return streamSSE(c, async (stream) => {
		const beforeSnapshot = captureVaultSnapshot(config, db);

		await stream.writeSSE({
			event: "start",
			data: JSON.stringify({
				engine: "agy",
				tier: "pro",
				effort,
				mode,
				request_id: proJob.request_id,
			}),
		});

		for (const tool of plannedTools) {
			await stream.writeSSE({
				event: "tool",
				data: JSON.stringify({
					name: tool.name,
					icon: tool.icon,
					status: "running",
					summary: tool.summary,
					request_id: proJob.request_id,
				}),
			});
		}

		const proc = Bun.spawn([config.agyBin, ...args], {
			cwd: config.vaultPath,
			stdout: "pipe",
			stderr: "pipe",
			env: { ...process.env },
		});

		registerJobCancel(proJob.id, () => {
			try {
				proc.kill("SIGTERM");
			} catch {}
		});

		stream.onAbort(() => {
			try {
				proc.kill("SIGTERM");
			} catch {}
		});

		const decoder = new TextDecoder();
		let fullText = "";
		let stderrText = "";

		const readStderr = (async () => {
			if (!proc.stderr) return;
			const reader = proc.stderr.getReader();
			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					stderrText += decoder.decode(value, { stream: true });
				}
			} catch {}
		})();

		if (proc.stdout) {
			const reader = proc.stdout.getReader();
			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					const chunk = decoder.decode(value, { stream: true });
					if (chunk) {
						fullText += chunk;
						await stream.writeSSE({
							event: "chunk",
							data: JSON.stringify({ text: chunk }),
						});
					}
				}
			} catch {}
		}

		await readStderr;
		const exitCode = await proc.exited;
		const afterSnapshot = captureVaultSnapshot(config, db);
		const verifiedTools = verifyPlannedToolEffects(
			plannedTools,
			beforeSnapshot,
			afterSnapshot,
			exitCode,
		);
		const verifiedArtifacts = verifiedTools
			.map((t) => t.artifact_path)
			.filter((p): p is string => Boolean(p));

		for (const tool of verifiedTools) {
			await stream.writeSSE({
				event: "tool",
				data: JSON.stringify({
					...tool,
					request_id: proJob.request_id,
				}),
			});
		}

		if (exitCode !== 0 && !fullText.trim()) {
			const errMsg = stderrText.trim() || `agy exited with code ${exitCode}`;
			failQueueJob(proJob.id, errMsg, { exit_code: exitCode });
			logEvent(config.vaultPath, {
				level: "error",
				source: "ai",
				task: "agy_pro",
				msg: errMsg,
				error: `exitCode=${exitCode}`,
			});
			await stream.writeSSE({
				event: "error",
				data: JSON.stringify({
					exitCode,
					request_id: proJob.request_id,
					error: errMsg,
				}),
			});
			return;
		}

		const finalText = ensureNonEmptyReply(fullText, verifiedArtifacts, exitCode);
		if (!fullText.trim()) {
			await stream.writeSSE({
				event: "chunk",
				data: JSON.stringify({ text: finalText }),
			});
		}

		finishQueueJob(proJob.id, verifiedArtifacts.length > 0 ? verifiedArtifacts.join(", ") : "completed", {
			artifact_path: verifiedArtifacts[0],
			exit_code: exitCode,
		});
		emitEvent("vault.changed", { event: "ai_completed", mode, tier: "pro" });

		await stream.writeSSE({
			event: "done",
			data: JSON.stringify({
				ok: exitCode === 0,
				tier: "pro",
				effort,
				exitCode,
				request_id: proJob.request_id,
				text: finalText,
			}),
		});
	});
}
