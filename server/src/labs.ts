import type { Database } from "bun:sqlite";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import matter from "gray-matter";
import { countPendingApprovals, enqueueApproval, upsertRecord } from "./db.ts";
import { failQueueJob, finishQueueJob, startQueueJob } from "./queue.ts";
import { probeAllTools } from "./tools.ts";
import type {
	DecisionCreate,
	DecisionRecord,
	DemoSeedResult,
	JobRun,
	MediaAsset,
	MediaRenderRequest,
	MediaRenderResult,
	StoryboardRequest,
	StoryboardResult,
	ToolStatus,
	VaultRecord,
	VisualRenderRequest,
	VisualRenderResult,
} from "./types.ts";
import {
	BadRequestError,
	ensureVaultDirs,
	isTemplateFilename,
	NotFoundError,
	reindexVault,
	sanitizeSlug,
	validateSlug,
} from "./vault.ts";

export function probeToolsStatus(): ToolStatus[] {
	return probeAllTools();
}

function yamlEscape(v: string): string {
	return v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}

function toStr(val: unknown, fallback = ""): string {
	if (typeof val === "string") return val;
	if (val instanceof Date) return val.toISOString().slice(0, 10);
	if (typeof val === "number" || typeof val === "boolean") return String(val);
	return fallback;
}

export function renderDecisionMarkdown(d: DecisionRecord): string {
	const lines = ["---"];
	lines.push(`title: "${yamlEscape(d.title)}"`);
	lines.push(`date: "${yamlEscape(d.date)}"`);
	lines.push(`status: "${yamlEscape(d.status)}"`);
	if (d.project) lines.push(`project: "${yamlEscape(d.project)}"`);
	if (d.chosen) lines.push(`chosen: "${yamlEscape(d.chosen)}"`);
	lines.push("---");
	let out = `${lines.join("\n")}\n`;
	if (d.body) {
		out += `\n${d.body}`;
		if (!d.body.endsWith("\n")) out += "\n";
	}
	return out;
}

export function decisionFromMarkdown(slug: string, raw: string): DecisionRecord {
	const parsed = matter(raw);
	const fm = parsed.data as Record<string, unknown>;
	return {
		slug,
		title: toStr(fm.title, slug),
		date: toStr(fm.date, ""),
		status: toStr(fm.status, "accepted"),
		project: toStr(fm.project, ""),
		chosen: toStr(fm.chosen, ""),
		body: parsed.content.trim(),
		path: `decisions/${slug}.md`,
	};
}

export function decisionToVaultRecord(d: DecisionRecord): VaultRecord {
	return {
		id: `decision:${d.slug}`,
		kind: "decision",
		path: d.path,
		title: d.title,
		platform: "",
		status: d.status,
		frontmatter_json: JSON.stringify(d),
		body: d.body,
		updated_at: d.date,
	};
}

export function listDecisions(vaultPath: string): DecisionRecord[] {
	const dir = join(vaultPath, "decisions");
	if (!existsSync(dir)) return [];
	const out: DecisionRecord[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (
			!entry.isFile() ||
			!entry.name.endsWith(".md") ||
			entry.name.length <= 3 ||
			isTemplateFilename(entry.name)
		) {
			continue;
		}
		const slug = entry.name.slice(0, -3);
		try {
			const raw = readFileSync(join(dir, entry.name), "utf8");
			out.push(decisionFromMarkdown(slug, raw));
		} catch {
			// Skip unreadable decision file.
		}
	}
	return out;
}

export function createDecision(vaultPath: string, input: DecisionCreate): DecisionRecord {
	const slug = input.slug?.trim() || sanitizeSlug(input.title);
	validateSlug(slug);
	const rec: DecisionRecord = {
		slug,
		title: input.title,
		date: input.date?.trim() || new Date().toISOString().slice(0, 10),
		status: input.status?.trim() || "accepted",
		project: input.project ?? "",
		chosen: input.chosen ?? "",
		body: input.body ?? "",
		path: `decisions/${slug}.md`,
	};
	const dir = join(vaultPath, "decisions");
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, `${slug}.md`), renderDecisionMarkdown(rec), "utf8");
	return rec;
}

function classifyMediaKind(filename: string): string {
	if (/\.(png|svg|jpe?g|webp)$/i.test(filename)) return "image";
	if (/\.(mp4|mov|webm|gif)$/i.test(filename)) return "video";
	if (filename.endsWith(".tape")) return "tape";
	if (/\.(d2|typ)$/i.test(filename)) return "source";
	if (/\.(md|pdf)$/i.test(filename)) return "doc";
	return "file";
}

export function validateMediaFilename(filename: string): void {
	if (
		!filename ||
		filename === "." ||
		filename === ".." ||
		filename.includes("..") ||
		!/^[A-Za-z0-9._-]+$/.test(filename)
	) {
		throw new BadRequestError(`Invalid media filename: ${filename}`);
	}
}

export function mediaContentType(filename: string): string {
	if (filename.endsWith(".svg")) return "image/svg+xml";
	if (filename.endsWith(".png")) return "image/png";
	if (filename.endsWith(".jpg") || filename.endsWith(".jpeg")) return "image/jpeg";
	if (filename.endsWith(".webp")) return "image/webp";
	if (filename.endsWith(".gif")) return "image/gif";
	if (filename.endsWith(".mp4")) return "video/mp4";
	if (filename.endsWith(".webm")) return "video/webm";
	if (filename.endsWith(".wav")) return "audio/wav";
	return "text/plain; charset=utf-8";
}

export function readMediaFile(
	vaultPath: string,
	project: string,
	filename: string,
): { bytes: Uint8Array; contentType: string } {
	validateSlug(project);
	validateMediaFilename(filename);
	const absPath = join(vaultPath, "media", project, filename);
	if (!existsSync(absPath)) {
		throw new NotFoundError(`Media file not found: ${project}/${filename}`);
	}
	return {
		bytes: readFileSync(absPath),
		contentType: mediaContentType(filename),
	};
}

export function deleteDecision(vaultPath: string, slug: string): { ok: true; path: string } {
	validateSlug(slug);
	const relPath = `decisions/${slug}.md`;
	const absPath = join(vaultPath, relPath);
	if (!existsSync(absPath)) {
		throw new NotFoundError(`Decision not found: ${slug}`);
	}
	rmSync(absPath);
	return { ok: true, path: relPath };
}

export function deleteMediaFile(
	vaultPath: string,
	project: string,
	filename: string,
): { ok: true; path: string } {
	validateSlug(project);
	validateMediaFilename(filename);
	const relPath = `media/${project}/${filename}`;
	const absPath = join(vaultPath, relPath);
	if (!existsSync(absPath)) {
		throw new NotFoundError(`Media file not found: ${project}/${filename}`);
	}
	rmSync(absPath);
	return { ok: true, path: relPath };
}

export function renameMediaFile(
	vaultPath: string,
	project: string,
	filename: string,
	newFilename: string,
): { ok: true; old_path: string; path: string; filename: string } {
	validateSlug(project);
	validateMediaFilename(filename);
	const cleanNew = newFilename.trim();
	validateMediaFilename(cleanNew);
	const oldRel = `media/${project}/${filename}`;
	const newRel = `media/${project}/${cleanNew}`;
	const oldAbs = join(vaultPath, oldRel);
	const newAbs = join(vaultPath, newRel);
	if (!existsSync(oldAbs)) {
		throw new NotFoundError(`Media file not found: ${project}/${filename}`);
	}
	if (oldRel === newRel) {
		return { ok: true, old_path: oldRel, path: newRel, filename: cleanNew };
	}
	if (existsSync(newAbs)) {
		throw new BadRequestError(`Target file already exists: ${project}/${cleanNew}`);
	}
	renameSync(oldAbs, newAbs);
	return { ok: true, old_path: oldRel, path: newRel, filename: cleanNew };
}

export function listMediaAssets(vaultPath: string): MediaAsset[] {
	const root = join(vaultPath, "media");
	if (!existsSync(root)) return [];
	const out: MediaAsset[] = [];
	for (const d of readdirSync(root, { withFileTypes: true })) {
		if (!d.isDirectory() || d.name.startsWith(".")) continue;
		const projDir = join(root, d.name);
		for (const f of readdirSync(projDir, { withFileTypes: true })) {
			if (!f.isFile() || f.name.startsWith(".")) continue;
			out.push({
				project: d.name,
				filename: f.name,
				kind: classifyMediaKind(f.name),
				path: `media/${d.name}/${f.name}`,
			});
		}
	}
	return out;
}

function visualExts(tool: string): [string, string] {
	if (tool === "d2") return ["d2", "svg"];
	if (tool === "typst") return ["typ", "pdf"];
	if (tool === "freeze") return ["txt", "svg"];
	if (tool === "takumi") return ["json", "png"];
	throw new BadRequestError(`Unsupported visual tool: ${tool}`);
}

interface VisualCliResult {
	ok: boolean;
	exit_code: number;
	stderr: string;
	error_line?: number;
}

function extractErrorLine(stderr: string): number | undefined {
	const colonMatch = stderr.match(/:(\d+):\d+/);
	if (colonMatch) return Number(colonMatch[1]);
	const lineMatch = stderr.match(/line\s+(\d+)/i);
	if (lineMatch) return Number(lineMatch[1]);
	return undefined;
}

function runVisualCli(
	tool: string,
	srcAbs: string,
	outAbs: string,
	theme?: "ink" | "paper",
): VisualCliResult {
	const args =
		tool === "d2"
			? theme === "ink"
				? ["--theme=200", srcAbs, outAbs]
				: [srcAbs, outAbs]
			: tool === "typst"
				? ["compile", srcAbs, outAbs]
				: tool === "freeze"
					? [srcAbs, "-o", outAbs]
					: ["render", srcAbs, "-o", outAbs];
	try {
		const proc = Bun.spawnSync([tool, ...args], {
			stdout: "pipe",
			stderr: "pipe",
			timeout: 10_000,
		});
		const stderr = new TextDecoder().decode(proc.stderr).trim();
		const exitCode = proc.exitCode ?? 1;
		return {
			ok: exitCode === 0,
			exit_code: exitCode,
			stderr,
			...(stderr ? { error_line: extractErrorLine(stderr) } : {}),
		};
	} catch (err) {
		return {
			ok: false,
			exit_code: 1,
			stderr: err instanceof Error ? err.message : String(err),
		};
	}
}

export function renderVisual(vaultPath: string, req: VisualRenderRequest): VisualRenderResult {
	const missing: string[] = [];
	if (!req?.tool?.trim()) missing.push("tool");
	if (!req?.project?.trim()) missing.push("project");
	if (!req?.name?.trim()) missing.push("name");
	if (typeof req?.source !== "string" || !req.source.trim()) missing.push("source");
	if (missing.length > 0) {
		throw new BadRequestError(`Missing required field(s) for visual render: ${missing.join(", ")}`);
	}
	validateSlug(req.project);
	validateSlug(req.name);

	const job = startQueueJob({
		kind: "visual",
		title: `Render ${req.tool}: ${req.name}`,
		project: req.project,
	});

	const relDir = `media/${req.project}`;
	const absDir = join(vaultPath, relDir);
	mkdirSync(absDir, { recursive: true });

	// Browser-first direct SVG or Canvas PNG persistence (zero CLI required).
	if (req.tool === "svg") {
		const outRel = `${relDir}/${req.name}.svg`;
		writeFileSync(join(vaultPath, outRel), req.source, "utf8");
		finishQueueJob(job.id, outRel);
		return {
			status: "rendered",
			source_path: outRel,
			output_path: outRel,
			note: "Saved SVG asset directly to vault",
		};
	}

	if (req.tool === "canvas") {
		const trimmed = (req.source ?? "").trim();
		const base64Match = trimmed.match(/^data:image\/png;base64,(.+)$/i);
		if (base64Match) {
			const outRel = `${relDir}/${req.name}.png`;
			const bytes = Buffer.from(base64Match[1], "base64");
			writeFileSync(join(vaultPath, outRel), bytes);
			finishQueueJob(job.id, outRel);
			return {
				status: "rendered",
				source_path: outRel,
				output_path: outRel,
				note: "Saved Canvas PNG directly to vault",
			};
		}
		const outRel = `${relDir}/${req.name}.svg`;
		writeFileSync(join(vaultPath, outRel), trimmed, "utf8");
		finishQueueJob(job.id, outRel);
		return {
			status: "rendered",
			source_path: outRel,
			output_path: outRel,
			note: "Saved Canvas SVG directly to vault",
		};
	}

	const [srcExt, outExt] = visualExts(req.tool);

	const srcRel = `${relDir}/${req.name}.${srcExt}`;
	const srcAbs = join(vaultPath, srcRel);
	writeFileSync(srcAbs, req.source, "utf8");

	const outRel = `${relDir}/${req.name}.${outExt}`;
	const outAbs = join(vaultPath, outRel);

	if (!Bun.which(req.tool)) {
		finishQueueJob(job.id, `saved source only (${req.tool} not installed)`);
		return {
			status: "saved_source_only",
			source_path: srcRel,
			output_path: "",
			note: `${req.tool} CLI not installed; saved source only`,
		};
	}

	const cli = runVisualCli(req.tool, srcAbs, outAbs, req.theme);
	if (cli.ok && existsSync(outAbs)) {
		finishQueueJob(job.id, outRel);
		return {
			status: "rendered",
			source_path: srcRel,
			output_path: outRel,
			note: `Rendered via ${req.tool}`,
			exit_code: 0,
		};
	}

	finishQueueJob(job.id, `saved source only (${req.tool} failed, exit ${cli.exit_code})`);
	return {
		status: "saved_source_only",
		source_path: srcRel,
		output_path: "",
		note: `${req.tool} render failed (exit ${cli.exit_code}); saved source only`,
		exit_code: cli.exit_code,
		stderr: cli.stderr || `${req.tool} exited with code ${cli.exit_code}`,
		...(cli.error_line ? { error_line: cli.error_line } : {}),
	};
}

export function generateStoryboard(vaultPath: string, req: StoryboardRequest): StoryboardResult {
	const missing: string[] = [];
	if (!req?.project?.trim()) missing.push("project");
	if (!req?.title?.trim()) missing.push("title");
	if (missing.length > 0) {
		throw new BadRequestError(`Missing required field(s) for storyboard: ${missing.join(", ")}`);
	}
	validateSlug(req.project.trim());

	const project = req.project.trim();
	const title = req.title.trim();
	const mode = req.mode === "gif" ? "gif" : "video";
	const job = startQueueJob({
		kind: "media",
		title: `Storyboard (${mode.toUpperCase()}): ${title}`,
		project,
	});

	const relDir = `media/${project}`;
	const absDir = join(vaultPath, relDir);
	mkdirSync(absDir, { recursive: true });

	const hook = req.hook?.trim() || "Local-first workflow in under 60 seconds.";
	const customBeats = Array.isArray(req.beats)
		? req.beats.filter((b) => b && typeof b.copy === "string" && b.copy.trim())
		: [];
	const steps = Array.isArray(req.demo_steps)
		? req.demo_steps.map((s) => String(s).trim()).filter(Boolean)
		: [];

	let sb = `# ${title} — ${mode === "gif" ? "Silent GIF Loop" : "Narrated Demo Video"} Storyboard\n\n`;
	sb += `- **Project:** \`${project}\`\n`;
	sb += `- **Mode:** ${mode === "gif" ? "Silent GIF Loop (README / social autoplay, no audio)" : "Narrated Video MP4 (voiceover + burned captions)"}\n`;
	sb += `- **Target Runtime:** ${mode === "gif" ? "15–30s loop (1280x720, 15fps)" : "45–60s (16:9, 1280x720, 30fps)"}\n\n`;
	sb += `## Hook\n${hook}\n\n`;
	sb += "## Storyboard Beats\n";

	if (customBeats.length > 0) {
		customBeats.forEach((beat, idx) => {
			const header = [beat.time?.trim(), beat.label?.trim()].filter(Boolean).join(" · ") || `Beat ${idx + 1}`;
			sb += `### ${idx + 1}. ${header}\n${beat.copy.trim()}\n`;
			if (beat.cmd?.trim()) {
				sb += `\`${beat.cmd.trim()}\`\n`;
			}
			sb += "\n";
		});
	} else if (steps.length > 0) {
		steps.forEach((step, idx) => {
			sb += `${idx + 1}. ${step}\n`;
		});
		sb += "\n";
	} else {
		sb += "1. Show project overview and core command.\n\n";
	}

	if (mode === "video") {
		sb += "## Audio & Captions\n- Record voiceover via macOS Dictation / Kokoro-82M / chatterbox-mlx.\n- Burn captions with Parakeet-MLX + FFmpeg.\n\n";
	}

	sb += "## Call to Action\nLink repo, docs, and next milestone.\n";

	const outputFile = mode === "gif" ? "demo.gif" : "demo.mp4";
	let tape = `# Auto-generated by Taku Offline Media Lab (${mode})\n`;
	tape += `Output ${outputFile}\n`;
	tape += "Set FontSize 16\n";
	tape += "Set Width 1280\n";
	tape += "Set Height 720\n";
	tape += "Set Padding 24\n";
	if (mode === "gif") {
		tape += "Set Framerate 15\n";
	}
	tape += "Sleep 500ms\n";

	const safeEchoTitle = title.replace(/"/g, '\\"').replace(/'/g, "");
	if (customBeats.length > 0) {
		let emittedCmd = false;
		customBeats.forEach((beat, idx) => {
			const meta =
				[beat.time?.trim(), beat.label?.trim()].filter(Boolean).join(" ") ||
				`Beat ${idx + 1}`;
			const copyLine = beat.copy.trim().replace(/\r?\n+/g, " ");
			tape += `# [${meta}] ${copyLine}\n`;
			const cmd = beat.cmd?.trim();
			if (cmd) {
				const escaped = cmd.replace(/"/g, '\\"').replace(/\r?\n/g, " ");
				tape += `Type "${escaped}"\nEnter\nSleep 1500ms\n`;
				emittedCmd = true;
			}
		});
		if (!emittedCmd) {
			tape += `Type "echo '${safeEchoTitle}'"\nEnter\nSleep 1s\n`;
		}
	} else if (steps.length > 0) {
		for (const step of steps) {
			const escaped = step.replace(/"/g, '\\"').replace(/\r?\n/g, " ");
			tape += `Type "${escaped}"\nEnter\nSleep 1500ms\n`;
		}
	} else {
		tape += `Type "echo '${safeEchoTitle}'"\nEnter\nSleep 1s\n`;
	}
	tape += "Sleep 1s\n";

	const sbRel = `${relDir}/storyboard.md`;
	const tapeRel = `${relDir}/demo.tape`;
	writeFileSync(join(vaultPath, sbRel), sb, "utf8");
	writeFileSync(join(vaultPath, tapeRel), tape, "utf8");

	finishQueueJob(job.id, `${sbRel} (${mode})`);
	return {
		storyboard_path: sbRel,
		tape_path: tapeRel,
	};
}

function insertMediaJobRun(
	db: Database,
	jobName: string,
	status: "ok" | "failed",
	logTail: string,
): JobRun {
	const row = db.query("SELECT COUNT(*) as cnt FROM job_runs;").get() as { cnt: number } | null;
	const nextNum = (row?.cnt ?? 0) + 1;
	const id = `job-${nextNum}`;

	db.query(
		`INSERT INTO job_runs (id, job_name, status, log_tail, started_at, finished_at)
		VALUES (?, ?, ?, ?, datetime('now'), datetime('now'));`,
	).run(id, jobName, status, logTail);

	const job = db
		.query(
			`SELECT id, job_name, status, COALESCE(log_tail, '') as log_tail, started_at, COALESCE(finished_at, '') as finished_at
			FROM job_runs WHERE id = ?;`,
		)
		.get(id) as JobRun | null;

	return (
		job ?? {
			id,
			job_name: jobName,
			status,
			log_tail: logTail,
			started_at: "",
			finished_at: "",
		}
	);
}

export function renderMediaAsset(
	vaultPath: string,
	db: Database,
	req: MediaRenderRequest,
): MediaRenderResult {
	if (!req?.project?.trim()) {
		throw new BadRequestError("project is required for media render");
	}
	const project = req.project.trim();
	validateSlug(project);

	if (req.tool !== "vhs" && req.tool !== "ffmpeg") {
		throw new BadRequestError(`Unsupported media tool: ${String(req?.tool ?? "")}`);
	}
	const tool = req.tool;

	const inputFile = req.input_file?.trim() || (tool === "vhs" ? "demo.tape" : "demo.mp4");
	validateMediaFilename(inputFile);

	const requestedOutput = req.output_file?.trim() || "";
	if (requestedOutput) {
		validateMediaFilename(requestedOutput);
	}
	const outputFile = tool === "ffmpeg" ? requestedOutput || "demo-out.mp4" : requestedOutput;

	const relDir = `media/${project}`;
	const absDir = join(vaultPath, relDir);
	const inputAbs = join(absDir, inputFile);
	const jobName = `media:${tool}:${project}`;

	if (!Bun.which(tool)) {
		const installHint = `brew install ${tool}`;
		const errorMsg = `${tool} CLI not installed`;
		const logTail = `${errorMsg}. Install with: ${installHint}`;
		const job = insertMediaJobRun(db, jobName, "failed", logTail);
		return {
			ok: false,
			status: "missing_cli",
			tool,
			output_path: "",
			log_tail: logTail,
			job,
			install_hint: installHint,
			error: errorMsg,
		};
	}

	if (!existsSync(inputAbs)) {
		const logTail = `Missing input file: ${relDir}/${inputFile}`;
		const job = insertMediaJobRun(db, jobName, "failed", logTail);
		return {
			ok: false,
			status: "failed",
			tool,
			output_path: "",
			log_tail: logTail,
			job,
			error: `Input file not found: ${inputFile}`,
		};
	}

	let tapeOutputHint = "";
	if (tool === "vhs" && !outputFile) {
		try {
			const tapeContent = readFileSync(inputAbs, "utf8");
			const match = tapeContent.match(/^\s*Output\s+([^\s#]+)/im);
			if (match?.[1]) tapeOutputHint = match[1].trim();
		} catch {}
	}

	const qJob = startQueueJob({
		kind: "media",
		title: `Render ${tool}: ${inputFile}`,
		project,
	});

	const args =
		tool === "vhs"
			? outputFile
				? [inputFile, "-o", outputFile]
				: [inputFile]
			: ["-y", "-i", inputFile, outputFile];

	try {
		const proc = Bun.spawnSync([tool, ...args], {
			cwd: absDir,
			stdout: "pipe",
			stderr: "pipe",
			timeout: 60_000,
		});
		const stderr = new TextDecoder().decode(proc.stderr).trim();
		const stdout = new TextDecoder().decode(proc.stdout).trim();
		const combinedLog = [stderr, stdout].filter(Boolean).join("\n").slice(-1000);

		if (!proc.signalCode && proc.exitCode === 0) {
			const resolvedOutFile =
				outputFile ||
				(tapeOutputHint && existsSync(join(absDir, tapeOutputHint)) ? tapeOutputHint : "") ||
				(existsSync(join(absDir, "demo.gif")) ? "demo.gif" : "") ||
				(existsSync(join(absDir, "demo.mp4")) ? "demo.mp4" : "") ||
				tapeOutputHint;
			const outRel = resolvedOutFile ? `${relDir}/${resolvedOutFile}` : "";
			const logTail = combinedLog || `Rendered ${outRel || inputFile}`;
			const job = insertMediaJobRun(db, jobName, "ok", logTail);
			finishQueueJob(qJob.id, outRel || inputFile);
			return {
				ok: true,
				status: "rendered",
				tool,
				output_path: outRel,
				log_tail: logTail,
				job,
			};
		}

		const errorMsg = proc.signalCode
			? `${tool} timed out (${proc.signalCode})`
			: combinedLog || `${tool} exited with code ${proc.exitCode ?? 1}`;
		const job = insertMediaJobRun(db, jobName, "failed", errorMsg.slice(-1000));
		failQueueJob(qJob.id, errorMsg);
		return {
			ok: false,
			status: "failed",
			tool,
			output_path: "",
			log_tail: combinedLog || errorMsg,
			job,
			error: errorMsg,
		};
	} catch (err) {
		const errorMsg = err instanceof Error ? err.message : String(err);
		const job = insertMediaJobRun(db, jobName, "failed", errorMsg.slice(-1000));
		failQueueJob(qJob.id, errorMsg);
		return {
			ok: false,
			status: "failed",
			tool,
			output_path: "",
			log_tail: errorMsg,
			job,
			error: errorMsg,
		};
	}
}

function writeIfMissing(vaultPath: string, relPath: string, content: string): number {
	const absPath = join(vaultPath, relPath);
	if (existsSync(absPath)) return 0;
	mkdirSync(dirname(absPath), { recursive: true });
	writeFileSync(absPath, content, "utf8");
	return 1;
}

export function seedDemoWorkspace(vaultPath: string, db: Database): DemoSeedResult {
	ensureVaultDirs(vaultPath);
	let seeded = 0;

	seeded += writeIfMissing(
		vaultPath,
		"projects/taku.md",
		`---
title: "Taku Studio Engine"
status: "active"
updated: "2026-12-30"
summary: "Local-first personal studio workbench built with Bun, Hono, SQLite FTS5, and Svelte 5."
repo_path: "~/Development/taku"
repo_url: "https://github.com/dwskme/taku"
tech: "bun, hono, svelte, sqlite, mcp"
latest_tag: "v0.10.0-beta"
---

Taku keeps every project card, draft, decision, and storyboard in plain Markdown files with a rebuildable SQLite FTS5 index and a human-gated publishing queue.
`,
	);

	seeded += writeIfMissing(
		vaultPath,
		"projects/kiroku.md",
		`---
title: "Kiroku Media Library"
status: "active"
updated: "2026-12-30"
summary: "Offline-first tracker for books, anime, and films backed by local SQLite."
repo_path: "~/Development/apps/kiroku"
tech: "rust, sqlite, typescript"
latest_tag: "v0.3.0"
---

Read-only SQLite adapter surfaces active watching and reading items directly inside Taku's Desk unwind strip.
`,
	);

	seeded += writeIfMissing(
		vaultPath,
		"content/linkedin/taku-launch.md",
		`---
title: "Building Taku: A Local-First Studio Engine"
platform: "linkedin"
status: "ready"
created: "2026-12-30"
project: "taku"
---

Most creator dashboards lock your writing behind a SaaS database.

We built Taku to stay 100% local-first: plain Markdown + YAML in your Obsidian vault, indexed by SQLite FTS5, with a human approval gate before anything ever publishes externally.

Fast Autopilot keeps local actions instant while gating external site publishing through pending_approvals.
`,
	);

	seeded += writeIfMissing(
		vaultPath,
		"content/x/taku-thread.md",
		`---
title: "Taku v0.10.0-beta Architecture Thread"
platform: "x"
status: "draft"
created: "2026-12-30"
project: "taku"
---

1/ Built Taku: a local-first personal studio engine in Bun + Hono + Svelte 5. Zero SaaS lock-in, plain Markdown vault, rebuildable SQLite FTS5.

2/ Fast Autopilot executes local vault actions immediately; only content_publish_site writes to pending_approvals first.
`,
	);

	seeded += writeIfMissing(
		vaultPath,
		"decisions/local-first-vault.md",
		`---
title: "Markdown Vault as Source of Truth"
date: "2026-12-30"
status: "accepted"
project: "taku"
chosen: "Obsidian-compatible Markdown+YAML with rebuildable SQLite FTS5"
---

Keeping all studio records in plain Markdown ensures zero vendor lock-in, effortless git history, and instant rebuild of \`.taku/index.db\` at any time.
`,
	);

	seeded += writeIfMissing(
		vaultPath,
		"media/taku/architecture.svg",
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 320" width="760" height="320">
  <rect width="760" height="320" fill="#F8F7F4"/>
  <rect x="24" y="24" width="712" height="272" fill="none" stroke="#18181B" stroke-width="1.5"/>
  <text x="48" y="62" font-family="Georgia, serif" font-size="22" fill="#18181B">Taku Local-First Architecture</text>
  <line x1="48" y1="78" x2="712" y2="78" stroke="#D4D4D8" stroke-width="1"/>
  <rect x="48" y="112" width="184" height="128" fill="#FFFFFF" stroke="#18181B" stroke-width="1.5"/>
  <text x="64" y="146" font-family="ui-monospace, monospace" font-size="13" fill="#18181B">01. Atelier UI</text>
  <text x="64" y="172" font-family="system-ui, sans-serif" font-size="12" fill="#52525B">Svelte 5 + Vite</text>
  <text x="64" y="194" font-family="system-ui, sans-serif" font-size="12" fill="#52525B">127.0.0.1:5173</text>
  <line x1="232" y1="176" x2="288" y2="176" stroke="#18181B" stroke-width="1.5"/>
  <polygon points="288,176 280,171 280,181" fill="#18181B"/>
  <rect x="288" y="112" width="184" height="128" fill="#18181B" stroke="#18181B" stroke-width="1.5"/>
  <text x="304" y="146" font-family="ui-monospace, monospace" font-size="13" fill="#F8F7F4">02. Bun Engine</text>
  <text x="304" y="172" font-family="system-ui, sans-serif" font-size="12" fill="#D4D4D8">Hono API + Stdio MCP</text>
  <text x="304" y="194" font-family="system-ui, sans-serif" font-size="12" fill="#D4D4D8">SQLite FTS5 + agy -p</text>
  <line x1="472" y1="176" x2="528" y2="176" stroke="#18181B" stroke-width="1.5"/>
  <polygon points="528,176 520,171 520,181" fill="#18181B"/>
  <rect x="528" y="112" width="184" height="128" fill="#FFFFFF" stroke="#18181B" stroke-width="1.5"/>
  <text x="544" y="146" font-family="ui-monospace, monospace" font-size="13" fill="#18181B">03. StudioVault</text>
  <text x="544" y="172" font-family="system-ui, sans-serif" font-size="12" fill="#52525B">Markdown + YAML</text>
  <text x="544" y="194" font-family="system-ui, sans-serif" font-size="12" fill="#52525B">media/ + decisions/</text>
</svg>
`,
	);

	seeded += writeIfMissing(
		vaultPath,
		"media/taku/storyboard.md",
		`# Taku v0.10.0-beta — 60s Demo Storyboard

- **Project:** \`taku\`
- **Target Runtime:** 45–60s (16:9, 1280x720)

## 0:00–0:08 · Hook
One local command boots a Bun + Hono + SQLite FTS5 backend and editorial studio over your Obsidian vault.

## 0:08–0:48 · Live Demo Beats
1. \`bun run studio\` starts the Bun API + Vite UI cleanly.
2. Load Demo Workspace populates projects, drafts, decisions, and SVG architecture.
3. Queue publish from Studio -> Approve in Desk Approvals Drawer.

## 0:48–1:00 · Call to Action
Clone \`dwskme/taku\` and keep your entire creative workflow local-first.
`,
	);

	seeded += writeIfMissing(
		vaultPath,
		"media/taku/demo.tape",
		`# Auto-generated by Taku Offline Media Lab
Output demo.mp4
Set FontSize 16
Set Width 1280
Set Height 720
Set Padding 24
Sleep 500ms
Type "bun run studio"
Enter
Sleep 2s
`,
	);

	seeded += writeIfMissing(
		vaultPath,
		"daily/backlog.md",
		`# Daily Focus
- [ ] Walk through Taku investor demo flow
- [ ] Review queued LinkedIn launch post in Approvals
- [x] Verify Bun SQLite FTS5 index and stdio MCP server
`,
	);

	reindexVault(db, vaultPath);
	for (const d of listDecisions(vaultPath)) {
		upsertRecord(db, decisionToVaultRecord(d));
	}

	if (countPendingApprovals(db) === 0) {
		enqueueApproval(
			db,
			"publish_site",
			"content/linkedin/taku-launch.md",
			JSON.stringify({
				title: "Building Taku: A Local-First Studio Engine",
				platform: "linkedin",
			}),
			"demo",
		);
		seeded += 1;
	}

	return { ok: true, seeded };
}
