import type { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { readDailyBrief } from "./adapters.ts";
import { expandHome } from "./config.ts";
import { countPendingApprovals } from "./db.ts";
import { createDecision, listDecisions } from "./labs.ts";
import { listTasks } from "./tasks.ts";
import type { DecisionRecord, LogEntry, TakuConfig } from "./types.ts";
import { getProject, listContent, NotFoundError } from "./vault.ts";

export interface LaunchKitResult {
	project: string;
	title: string;
	commits: string[];
	linkedin: string;
	x_thread: string[];
	reddit: string;
	changelog: string[];
}

export interface AutoAdrResult {
	project: string;
	title: string;
	markdown: string;
	saved?: DecisionRecord;
}

export interface LogAnalysisResult {
	total_entries: number;
	error_count: number;
	warn_count: number;
	top_source: string;
	top_pattern: string;
	summary: string;
	actions: string[];
	ai_prompt: string;
}

export interface MorningTriageResult {
	date: string;
	pending_approvals: number;
	top_three: Array<{ source: "focus" | "task" | "approval"; title: string; project?: string }>;
	note: string;
}

export interface CampaignBundleResult {
	project: string;
	filename: string;
	markdown: string;
	counts: {
		drafts: number;
		decisions: number;
		tasks: number;
	};
}

export function readRecentGitCommits(repoPath: string, limit = 10): string[] {
	if (!repoPath) return [];
	const abs = expandHome(repoPath);
	if (!existsSync(abs)) return [];
	try {
		const proc = Bun.spawnSync(["git", "-C", abs, "log", `-n`, String(limit), "--pretty=format:%s"], {
			stdout: "pipe",
			stderr: "ignore",
		});
		if (proc.exitCode !== 0) return [];
		return new TextDecoder()
			.decode(proc.stdout)
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);
	} catch {
		return [];
	}
}

export function buildLaunchKit(
	vaultPath: string,
	projectSlug: string,
	commitsInput: string[],
): LaunchKitResult {
	const project = getProject(vaultPath, projectSlug);
	const title = project?.title || projectSlug;
	const summary = project?.summary?.trim() || "Local-first engineering update.";
	const commits = commitsInput.map((c) => c.trim()).filter(Boolean).slice(0, 12);
	const bullets =
		commits.length > 0
			? commits.slice(0, 5).map((c) => `- ${c}`)
			: ["- Shipped core workflow updates and verified locally."];

	const linkedin = [
		`Shipped a new round of updates in ${title}.`,
		"",
		summary,
		"",
		"What actually changed:",
		...bullets,
		"",
		"Honest limit: still validating edge cases in daily use before locking the API.",
	].join("\n");

	const xThread = [
		`1/ Update in ${title}: ${summary}`,
		`2/ Changes shipped:\n${bullets.slice(0, 3).join("\n")}`,
		`3/ Honest limit: local-first and single-user by design. What would break first in your workflow?`,
	];

	const reddit = [
		`${title}: ${summary}`,
		"",
		"Recent changes:",
		...bullets,
		"",
		"Trade-offs / limits: intentionally kept lean without cloud sync or hosted accounts.",
	].join("\n");

	return {
		project: projectSlug,
		title,
		commits,
		linkedin,
		x_thread: xThread,
		reddit,
		changelog: bullets,
	};
}

export function draftAutoAdr(
	vaultPath: string,
	projectSlug: string,
	titleInput: string,
	contextNotes = "",
	save = false,
): AutoAdrResult {
	const project = getProject(vaultPath, projectSlug);
	const title = titleInput.trim() || `Architecture decision for ${project?.title || projectSlug}`;
	const date = new Date().toISOString().slice(0, 10);
	const context =
		contextNotes.trim() ||
		project?.summary?.trim() ||
		`Recorded while working on ${project?.title || projectSlug}.`;

	const markdown = `---
title: "${title.replace(/"/g, '\\"')}"
status: "accepted"
date: "${date}"
project: "${projectSlug}"
---

## Context
${context}

## Decision
Keep the change minimal, local-first, and verifiable against existing files and tests.

## Consequences
- Easier to inspect and roll back in plain Markdown/git.
- Avoids introducing new runtime dependencies or SaaS lock-in.

## Honest Limit
Revisit if multi-user concurrency or remote sync requirements emerge.
`;

	let saved: DecisionRecord | undefined;
	if (save) {
		saved = createDecision(vaultPath, {
			title,
			project: projectSlug,
			status: "accepted",
			chosen: "Keep local-first & minimal",
			body: markdown,
		});
	}

	return {
		project: projectSlug,
		title,
		markdown,
		saved,
	};
}

export function analyzeLogRootCause(entries: LogEntry[]): LogAnalysisResult {
	const errors = entries.filter((e) => e.level === "error");
	const warns = entries.filter((e) => e.level === "warn");
	const relevant = errors.length > 0 ? errors : warns;

	if (relevant.length === 0) {
		return {
			total_entries: entries.length,
			error_count: 0,
			warn_count: 0,
			top_source: "none",
			top_pattern: "No errors or warnings recorded.",
			summary: "Logs are clean — no failing patterns detected.",
			actions: ["Continue normal work."],
			ai_prompt: "Check Taku health and confirm all routes are responsive.",
		};
	}

	const bySource = new Map<string, number>();
	for (const entry of relevant) {
		const key = `${entry.source}:${entry.task}`;
		bySource.set(key, (bySource.get(key) ?? 0) + 1);
	}
	const [topSource, topCount] = [...bySource.entries()].sort((a, b) => b[1] - a[1])[0] ?? [
		"unknown",
		0,
	];
	const sample =
		relevant.find((e) => `${e.source}:${e.task}` === topSource) ?? relevant[0];
	const topPattern = (sample?.error || sample?.msg || "Unknown issue").slice(0, 180);

	return {
		total_entries: entries.length,
		error_count: errors.length,
		warn_count: warns.length,
		top_source: topSource,
		top_pattern: topPattern,
		summary: `${topCount} event(s) in ${topSource}: ${topPattern}`,
		actions: [
			`Inspect recent code handling ${topSource}.`,
			"Verify local CLI/endpoint availability if this is an external tool failure.",
			"Clear logs after verifying the fix so the badge stays accurate.",
		],
		ai_prompt: `Diagnose and fix this Taku log pattern (${errors.length} errors, ${warns.length} warnings):\nSource: ${topSource}\nMessage: ${topPattern}`,
	};
}

export function buildMorningTriage(config: TakuConfig, db: Database): MorningTriageResult {
	const date = new Date().toISOString().slice(0, 10);
	const daily = readDailyBrief(config, db);
	const tasks = listTasks(config.vaultPath);
	const pendingApprovals = countPendingApprovals(db);

	const topThree: MorningTriageResult["top_three"] = [];

	if (pendingApprovals > 0) {
		topThree.push({
			source: "approval",
			title: `Review ${pendingApprovals} pending approval item(s)`,
		});
	}

	for (const item of daily.backlog_items) {
		if (topThree.length >= 3) break;
		if (!item.done) {
			topThree.push({
				source: "focus",
				title: item.text,
			});
		}
	}

	const highTasks = tasks.filter((t) => t.status !== "done" && t.priority === "high");
	for (const task of highTasks) {
		if (topThree.length >= 3) break;
		topThree.push({
			source: "task",
			title: task.title,
			project: task.project,
		});
	}

	return {
		date,
		pending_approvals: pendingApprovals,
		top_three: topThree.slice(0, 3),
		note:
			topThree.length === 0
				? "Calm slate — pick 1 concrete task to focus on today."
				: `Capped at ${Math.min(3, topThree.length)} item(s) to prevent overload.`,
	};
}

export function buildCampaignBundle(vaultPath: string, projectSlug: string): CampaignBundleResult {
	const project = getProject(vaultPath, projectSlug);
	if (!project) {
		throw new NotFoundError(`Project '${projectSlug}' not found`);
	}
	const drafts = listContent(vaultPath).filter((c) => c.project === projectSlug);
	const decisions = listDecisions(vaultPath).filter((d) => d.project === projectSlug);
	const tasks = listTasks(vaultPath).filter((t) => t.project === projectSlug);

	const lines: string[] = [
		`# Campaign Bundle — ${project.title}`,
		"",
		`- Slug: \`${project.slug}\``,
		`- Status: ${project.status}`,
		`- Updated: ${project.updated}`,
		project.summary ? `- Summary: ${project.summary}` : "",
		"",
		`## Drafts (${drafts.length})`,
		...drafts.map((d) => `### ${d.title || d.slug} (${d.platform})\n\n${d.body.trim()}\n`),
		`## Decisions / ADRs (${decisions.length})`,
		...decisions.map((d) => `- **${d.title}** (${d.status}) — ${d.date}`),
		"",
		`## Tasks (${tasks.length})`,
		...tasks.map((t) => `- [${t.status === "done" ? "x" : " "}] ${t.title} (${t.priority})`),
		"",
	];

	return {
		project: projectSlug,
		filename: `${projectSlug}-campaign.md`,
		markdown: lines.filter((l) => l !== undefined).join("\n"),
		counts: {
			drafts: drafts.length,
			decisions: decisions.length,
			tasks: tasks.length,
		},
	};
}
