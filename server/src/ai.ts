import { existsSync } from "node:fs";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { emitEvent } from "./events.ts";
import type { TakuConfig } from "./types.ts";

export interface AiPromptRequest {
	prompt: string;
	context?: string;
	mode?: "ask" | "draft" | "brief" | "review";
	model?: string;
	effort?: "none" | "low" | "medium" | "high" | "xhigh" | "max";
}

function buildCompactPrompt(req: AiPromptRequest, config: TakuConfig): string {
	const mode = req.mode ?? "ask";
	const instructions = [
		"You are Taku's autonomous Fast Autopilot studio operator running via Antigravity Pro (zero-API-key local bridge).",
		`Vault root: ${config.vaultPath}`,
		"Capabilities: decide which Taku MCP tools to invoke (`vault_search`, `vault_read`, `vault_write`, `vault_delete`, `focus_manage`, `content_list`, `content_create`, `content_delete`, `content_publish_site`, `projects_scan`, `daily_brief`, `kiroku_status`, `decision_create`, `media_list`, `gh_repo_view`, `gh_repo_edit`, `gh_issue_manage`) and execute local vault, focus, draft, decision, and GitHub repo/issue changes immediately.",
		"Safety Gate: ONLY publishing to samirkc.dev (`content_publish_site`) requires human approval via `pending_approvals`. Never fabricate metrics.",
		"Response style: concise, active voice, zero AI fluff; list exact actions taken and any follow-up.",
		`Mode: ${mode}`,
	].join("\n");

	const parts = [`[Taku System]\n${instructions}`];
	if (req.context?.trim()) {
		parts.push(`[Context]\n${req.context.trim()}`);
	}
	parts.push(`[Request]\n${req.prompt.trim()}`);
	return parts.join("\n\n");
}

export async function handleAiPrompt(c: Context, config: TakuConfig): Promise<Response> {
	let body: AiPromptRequest;
	try {
		body = (await c.req.json()) as AiPromptRequest;
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	if (!body?.prompt || typeof body.prompt !== "string" || !body.prompt.trim()) {
		return c.json({ error: "prompt is required" }, 400);
	}

	if (!existsSync(config.agyBin)) {
		return c.json(
			{
				error: `Antigravity CLI not found at ${config.agyBin}. Set TAKU_AGY_BIN or install agy.`,
			},
			503,
		);
	}

	const fullPrompt = buildCompactPrompt(body, config);
	const args = ["-p", fullPrompt, "--output-format", "text", "--disable-slash-commands"];
	if (body.model && /^[A-Za-z0-9._:/-]+$/.test(body.model)) {
		args.push("--model", body.model);
	}
	if (
		body.effort &&
		["none", "low", "medium", "high", "xhigh", "max"].includes(body.effort)
	) {
		args.push("--effort", body.effort);
	}

	return streamSSE(c, async (stream) => {
		await stream.writeSSE({
			event: "start",
			data: JSON.stringify({ engine: "agy", mode: body.mode ?? "ask" }),
		});

		const proc = Bun.spawn([config.agyBin, ...args], {
			cwd: config.vaultPath,
			stdout: "pipe",
			stderr: "pipe",
			env: { ...process.env },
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

		if (exitCode !== 0 && !fullText.trim()) {
			await stream.writeSSE({
				event: "error",
				data: JSON.stringify({
					exitCode,
					error: stderrText.trim() || `agy exited with code ${exitCode}`,
				}),
			});
			return;
		}

		emitEvent("vault.changed", { event: "ai_completed", mode: body.mode ?? "ask" });

		await stream.writeSSE({
			event: "done",
			data: JSON.stringify({
				ok: exitCode === 0,
				exitCode,
				text: fullText,
			}),
		});
	});
}
