import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { emitEvent } from "./events.ts";
import { logEvent } from "./logger.ts";
import { failQueueJob, finishQueueJob, startQueueJob } from "./queue.ts";
import type { ToolStatus } from "./types.ts";

export interface ToolSpec {
	name: string;
	category: string;
	installArgs: string[];
	installCmd: string;
}

export const TOOL_SPECS: ToolSpec[] = [
	{
		name: "qmd",
		category: "search",
		installArgs: ["bun", "add", "-g", "@tobilu/qmd"],
		installCmd: "bun add -g @tobilu/qmd",
	},
	{
		name: "takumi",
		category: "visual",
		installArgs: ["bun", "add", "-g", "@takumi-rs/cli"],
		installCmd: "bun add -g @takumi-rs/cli",
	},
	{
		name: "typst",
		category: "visual",
		installArgs: ["brew", "install", "typst"],
		installCmd: "brew install typst",
	},
	{
		name: "d2",
		category: "visual",
		installArgs: ["brew", "install", "d2"],
		installCmd: "brew install d2",
	},
	{
		name: "freeze",
		category: "visual",
		installArgs: ["brew", "install", "charmbracelet/tap/freeze"],
		installCmd: "brew install charmbracelet/tap/freeze",
	},
	{
		name: "vhs",
		category: "media",
		installArgs: ["brew", "install", "vhs"],
		installCmd: "brew install vhs",
	},
	{
		name: "ffmpeg",
		category: "media",
		installArgs: ["brew", "install", "ffmpeg"],
		installCmd: "brew install ffmpeg",
	},
	{
		name: "asciinema",
		category: "media",
		installArgs: ["brew", "install", "asciinema"],
		installCmd: "brew install asciinema",
	},
	{
		name: "vale",
		category: "prose",
		installArgs: ["brew", "install", "vale"],
		installCmd: "brew install vale",
	},
	{
		name: "dagu",
		category: "automation",
		installArgs: ["brew", "install", "dagu-org/brew/dagu"],
		installCmd: "brew install dagu-org/brew/dagu",
	},
	{
		name: "hl",
		category: "logs",
		installArgs: ["brew", "install", "hl"],
		installCmd: "brew install hl",
	},
	{
		name: "lnav",
		category: "logs",
		installArgs: ["brew", "install", "lnav"],
		installCmd: "brew install lnav",
	},
];

const TOOL_SPEC_MAP = new Map(TOOL_SPECS.map((spec) => [spec.name, spec]));

export function getToolSpec(name: string): ToolSpec | undefined {
	return TOOL_SPEC_MAP.get(name);
}

export function probeTool(spec: ToolSpec): ToolStatus {
	const found = Bun.which(spec.name);
	return {
		name: spec.name,
		category: spec.category,
		installed: Boolean(found),
		path: found ?? "",
		installable: true,
		install_cmd: spec.installCmd,
	};
}

export function probeAllTools(): ToolStatus[] {
	return TOOL_SPECS.map(probeTool);
}

export async function handleToolInstall(
	c: Context,
	name: string,
	vaultPath?: string,
): Promise<Response> {
	const spec = getToolSpec(name);
	if (!spec) {
		return c.json(
			{
				error: `Tool '${name}' is not in the safe install allowlist (${TOOL_SPECS.map((t) => t.name).join(", ")})`,
			},
			400,
		);
	}

	const installerBin = spec.installArgs[0];
	if (!Bun.which(installerBin)) {
		return c.json(
			{
				error: `Required installer '${installerBin}' is not available on PATH`,
			},
			503,
		);
	}

	return streamSSE(c, async (stream) => {
		const qJob = startQueueJob({
			kind: "cli",
			title: `Install ${spec.name}`,
			detail: spec.installCmd,
		});
		await stream.writeSSE({
			event: "start",
			data: JSON.stringify({ tool: spec.name, cmd: spec.installCmd }),
		});

		const proc = Bun.spawn(spec.installArgs, {
			stdout: "pipe",
			stderr: "pipe",
			env: { ...process.env },
		});

		stream.onAbort(() => {
			try {
				proc.kill("SIGTERM");
			} catch {}
		});

		const pipeStream = async (
			readable: ReadableStream<Uint8Array> | null,
			channel: "stdout" | "stderr",
		) => {
			if (!readable) return;
			const reader = readable.getReader();
			const decoder = new TextDecoder();
			let buffer = "";
			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					buffer += decoder.decode(value, { stream: true });
					const lines = buffer.split(/\r?\n/);
					buffer = lines.pop() ?? "";
					for (const line of lines) {
						if (!line.trim()) continue;
						await stream.writeSSE({
							event: "log",
							data: JSON.stringify({ stream: channel, line }),
						});
					}
				}
				if (buffer.trim()) {
					await stream.writeSSE({
						event: "log",
						data: JSON.stringify({ stream: channel, line: buffer }),
					});
				}
			} catch {}
		};

		await Promise.all([pipeStream(proc.stdout, "stdout"), pipeStream(proc.stderr, "stderr")]);
		const exitCode = await proc.exited;
		const status = probeTool(spec);

		emitEvent("tool.installed", { tool: spec.name, ok: exitCode === 0, installed: status.installed });

		if (exitCode !== 0) {
			failQueueJob(qJob.id, `exitCode=${exitCode}`);
			if (vaultPath) {
				logEvent(vaultPath, {
					level: "error",
					source: "tools",
					task: `install:${spec.name}`,
					msg: `${spec.installCmd} failed with exit code ${exitCode}`,
					error: `exitCode=${exitCode}`,
				});
			}
			await stream.writeSSE({
				event: "error",
				data: JSON.stringify({
					tool: spec.name,
					exitCode,
					error: `${spec.installCmd} exited with code ${exitCode}`,
					status,
				}),
			});
			return;
		}

		finishQueueJob(qJob.id, status.installed ? status.path : "installed");
		await stream.writeSSE({
			event: "done",
			data: JSON.stringify({
				ok: true,
				exitCode,
				tool: spec.name,
				status,
			}),
		});
	});
}
