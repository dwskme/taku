import type { Database } from "bun:sqlite";
import { enqueueApproval, upsertRecord } from "./db.ts";
import { decisionToVaultRecord } from "./labs.ts";
import { listTasks, updateTask } from "./tasks.ts";
import {
	buildContentRecord,
	contentToVaultRecord,
	getProject,
	NotFoundError,
	sanitizeSlug,
	writeContent,
} from "./vault.ts";
import { draftAutoAdr } from "./workflows.ts";

export interface TaskTreeStep {
	id: string;
	label: string;
	model_tier: "instant" | "local-small" | "pro";
	status: "done" | "needs_human" | "pending" | "skipped";
	detail: string;
	requires_human?: boolean;
	choices?: string[];
}

export interface TaskTreeResult {
	task_id: string;
	task_title: string;
	branch: "draft" | "adr" | "release" | "general";
	status: "completed" | "awaiting_human";
	steps: TaskTreeStep[];
	artifact_path?: string;
	human_prompt?: string;
	choices?: string[];
	token_estimate: number;
}

export function classifyTaskBranch(title: string): TaskTreeResult["branch"] {
	const t = title.toLowerCase();
	if (/\b(adr|decision|architecture|spec)\b/.test(t)) return "adr";
	if (/\b(release|publish|ship|deploy|tag)\b/.test(t)) return "release";
	if (/\b(post|blog|thread|launch|write|draft|linkedin|reddit)\b/.test(t)) return "draft";
	return "general";
}

export function runTaskDecisionTree(
	vaultPath: string,
	db: Database,
	taskId: string,
	opts?: { decision?: "approve" | "mark_done" | "skip"; note?: string },
): TaskTreeResult {
	const task = listTasks(vaultPath).find((t) => t.id === taskId);
	if (!task) {
		throw new NotFoundError(`Task '${taskId}' not found`);
	}

	const branch = classifyTaskBranch(task.title);
	const project = task.project ? getProject(vaultPath, task.project) : null;
	const decision = opts?.decision;
	const steps: TaskTreeStep[] = [];

	steps.push({
		id: "classify",
		label: `Classify task → "${branch}" branch`,
		model_tier: "instant",
		status: "done",
		detail: `Deterministic decision-tree match (0 tokens)${project ? ` · project: ${project.slug}` : ""}`,
	});

	if (decision === "skip") {
		steps.push({
			id: "human_gate",
			label: "Human decision: skipped",
			model_tier: "instant",
			status: "skipped",
			detail: opts?.note?.trim() || "Task left unchanged on the Board.",
		});
		return {
			task_id: task.id,
			task_title: task.title,
			branch,
			status: "completed",
			steps,
			token_estimate: 0,
		};
	}

	if (decision === "mark_done") {
		updateTask(vaultPath, task.id, { status: "done" });
		steps.push({
			id: "complete",
			label: "Move task to Done",
			model_tier: "instant",
			status: "done",
			detail: "Updated boards/tasks.md → done.",
		});
		return {
			task_id: task.id,
			task_title: task.title,
			branch,
			status: "completed",
			steps,
			token_estimate: 0,
		};
	}

	if (task.status === "backlog" || task.status === "todo") {
		updateTask(vaultPath, task.id, { status: "in_progress" });
	}
	steps.push({
		id: "start",
		label: "Move task to In Progress",
		model_tier: "instant",
		status: "done",
		detail: "Task claimed in boards/tasks.md.",
	});

	if (branch === "draft") {
		const slug = sanitizeSlug(task.title);
		const draft = buildContentRecord(slug, {
			platform: "linkedin",
			title: task.title,
			status: "draft",
			project: task.project || "",
			body: [
				`${project?.summary?.trim() || task.title}.`,
				"",
				"What changed:",
				"- Keep it factual and concrete before posting.",
				"",
				"Honest limit: [add one trade-off before publishing]",
			].join("\n"),
		});
		const relPath = writeContent(vaultPath, draft);
		upsertRecord(db, contentToVaultRecord(draft));
		steps.push({
			id: "create_draft",
			label: "Generate starter draft in Studio",
			model_tier: "instant",
			status: "done",
			detail: `Saved ${relPath}`,
		});
		if (decision === "approve") {
			const approval = enqueueApproval(
				db,
				"publish.site",
				relPath,
				JSON.stringify({ task_id: task.id, path: relPath, title: task.title }),
				"task-tree",
			);
			steps.push({
				id: "queue_approval",
				label: "Queued in Approvals",
				model_tier: "instant",
				status: "done",
				detail: `Approval ${approval.id} created (human approval required to publish).`,
			});
			return {
				task_id: task.id,
				task_title: task.title,
				branch,
				status: "completed",
				steps,
				artifact_path: relPath,
				token_estimate: 0,
			};
		}
		steps.push({
			id: "human_gate",
			label: "Review draft & choose next step",
			model_tier: "local-small",
			status: "needs_human",
			requires_human: true,
			choices: ["approve", "mark_done", "skip"],
			detail: "Confirm whether to queue for publishing approval or mark task done.",
		});
		return {
			task_id: task.id,
			task_title: task.title,
			branch,
			status: "awaiting_human",
			steps,
			artifact_path: relPath,
			human_prompt: `Draft created at ${relPath}. Queue it for publishing approval or mark the task done?`,
			choices: ["approve", "mark_done", "skip"],
			token_estimate: 0,
		};
	}

	if (branch === "adr") {
		const res = draftAutoAdr(vaultPath, task.project || "taku", task.title, task.notes || "", true);
		if (res.saved) {
			upsertRecord(db, decisionToVaultRecord(res.saved));
		}
		steps.push({
			id: "create_adr",
			label: "Create structured ADR note",
			model_tier: "instant",
			status: "done",
			detail: res.saved ? `Saved ${res.saved.path}` : "ADR generated.",
		});
		steps.push({
			id: "human_gate",
			label: "Review ADR & mark task done",
			model_tier: "instant",
			status: "needs_human",
			requires_human: true,
			choices: ["mark_done", "skip"],
			detail: "Verify Context/Decision/Honest Limit before closing the task.",
		});
		return {
			task_id: task.id,
			task_title: task.title,
			branch,
			status: "awaiting_human",
			steps,
			artifact_path: res.saved?.path,
			human_prompt: `ADR saved${res.saved?.path ? ` to ${res.saved.path}` : ""}. Mark task done?`,
			choices: ["mark_done", "skip"],
			token_estimate: 0,
		};
	}

	if (branch === "release") {
		if (decision === "approve") {
			const approval = enqueueApproval(
				db,
				"github.release",
				task.project || task.id,
				JSON.stringify({ task_id: task.id, title: task.title, project: task.project || "" }),
				"task-tree",
			);
			steps.push({
				id: "queue_release",
				label: "Queued release approval",
				model_tier: "instant",
				status: "done",
				detail: `Approval ${approval.id} created in pending_approvals.`,
			});
			return {
				task_id: task.id,
				task_title: task.title,
				branch,
				status: "completed",
				steps,
				token_estimate: 0,
			};
		}
		steps.push({
			id: "human_gate",
			label: "Approval gate: external release",
			model_tier: "instant",
			status: "needs_human",
			requires_human: true,
			choices: ["approve", "mark_done", "skip"],
			detail: "External release actions always require human approval.",
		});
		return {
			task_id: task.id,
			task_title: task.title,
			branch,
			status: "awaiting_human",
			steps,
			human_prompt: `Ready to queue "${task.title}" in Approvals?`,
			choices: ["approve", "mark_done", "skip"],
			token_estimate: 0,
		};
	}

	steps.push({
		id: "human_gate",
		label: "Choose how to proceed",
		model_tier: "instant",
		status: "needs_human",
		requires_human: true,
		choices: ["mark_done", "skip"],
		detail: "Task is now In Progress. Mark done when complete, or continue chatting with AI.",
	});
	return {
		task_id: task.id,
		task_title: task.title,
		branch: "general",
		status: "awaiting_human",
		steps,
		human_prompt: `Task "${task.title}" moved to In Progress. Ask a follow-up question below or mark it done.`,
		choices: ["mark_done", "skip"],
		token_estimate: 0,
	};
}
