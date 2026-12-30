import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import matter from "gray-matter";
import type { TaskCreate, TaskPriority, TaskRecord, TaskStatus, TaskUpdate } from "./types.ts";
import { BadRequestError, NotFoundError } from "./vault.ts";

const VALID_STATUSES = new Set<TaskStatus>(["backlog", "todo", "in_progress", "done"]);
const VALID_PRIORITIES = new Set<TaskPriority>(["low", "medium", "high"]);

function tasksFilePath(vaultPath: string): string {
	return join(vaultPath, "boards", "tasks.md");
}

function normalizeStatus(status?: string): TaskStatus {
	if (status && VALID_STATUSES.has(status as TaskStatus)) {
		return status as TaskStatus;
	}
	return "todo";
}

function normalizePriority(priority?: string): TaskPriority {
	if (priority && VALID_PRIORITIES.has(priority as TaskPriority)) {
		return priority as TaskPriority;
	}
	return "medium";
}

function readAllTasks(vaultPath: string): TaskRecord[] {
	const path = tasksFilePath(vaultPath);
	if (!existsSync(path)) return [];
	try {
		const raw = readFileSync(path, "utf8");
		const parsed = matter(raw);
		const list = parsed.data?.tasks;
		if (!Array.isArray(list)) return [];
		return list
			.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
			.map((item) => ({
				id: String(item.id ?? ""),
				title: String(item.title ?? ""),
				status: normalizeStatus(typeof item.status === "string" ? item.status : undefined),
				project: typeof item.project === "string" ? item.project : "",
				tags: Array.isArray(item.tags)
					? item.tags.map((t) => String(t).trim()).filter(Boolean)
					: [],
				priority: normalizePriority(typeof item.priority === "string" ? item.priority : undefined),
				due: typeof item.due === "string" ? item.due : "",
				notes: typeof item.notes === "string" ? item.notes : "",
				created: typeof item.created === "string" ? item.created : "",
				updated: typeof item.updated === "string" ? item.updated : "",
			}))
			.filter((t) => t.id && t.title);
	} catch {
		return [];
	}
}

function writeAllTasks(vaultPath: string, tasks: TaskRecord[]): void {
	const path = tasksFilePath(vaultPath);
	mkdirSync(dirname(path), { recursive: true });

	const sections: Record<TaskStatus, string> = {
		backlog: "Backlog",
		todo: "To Do",
		in_progress: "In Progress",
		done: "Done",
	};

	const mdLines = ["# Taku Tasks Board", ""];
	for (const status of ["in_progress", "todo", "backlog", "done"] as TaskStatus[]) {
		const group = tasks.filter((t) => t.status === status);
		if (group.length === 0) continue;
		mdLines.push(`## ${sections[status]}`);
		for (const t of group) {
			const mark = t.status === "done" ? "x" : " ";
			const proj = t.project ? ` \`@${t.project}\`` : "";
			const due = t.due ? ` (due ${t.due})` : "";
			const tags = t.tags.length > 0 ? ` ${t.tags.map((tag) => `#${tag}`).join(" ")}` : "";
			mdLines.push(`- [${mark}] ${t.title}${proj}${due}${tags}`);
		}
		mdLines.push("");
	}

	const rendered = matter.stringify(mdLines.join("\n"), {
		title: "Taku Tasks Board",
		updated: new Date().toISOString().slice(0, 10),
		tasks,
	});
	writeFileSync(path, rendered, "utf8");
}

export function listTasks(
	vaultPath: string,
	filters: { project?: string; status?: string; tag?: string } = {},
): TaskRecord[] {
	const all = readAllTasks(vaultPath);
	const project = filters.project?.trim().toLowerCase() || "";
	const status = filters.status?.trim().toLowerCase() || "";
	const tag = filters.tag?.trim().toLowerCase() || "";

	return all.filter((t) => {
		if (project && t.project.toLowerCase() !== project) return false;
		if (status && t.status.toLowerCase() !== status) return false;
		if (tag && !t.tags.some((tg) => tg.toLowerCase() === tag)) return false;
		return true;
	});
}

export function createTask(vaultPath: string, input: TaskCreate): TaskRecord {
	const title = input.title?.trim();
	if (!title) {
		throw new BadRequestError("Task title is required");
	}
	const tasks = readAllTasks(vaultPath);
	const now = new Date().toISOString();
	const id = `tsk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
	const record: TaskRecord = {
		id,
		title,
		status: normalizeStatus(input.status),
		project: input.project?.trim() ?? "",
		tags: Array.isArray(input.tags) ? input.tags.map((t) => String(t).trim()).filter(Boolean) : [],
		priority: normalizePriority(input.priority),
		due: input.due?.trim() ?? "",
		notes: input.notes?.trim() ?? "",
		created: now,
		updated: now,
	};
	tasks.unshift(record);
	writeAllTasks(vaultPath, tasks);
	return record;
}

export function updateTask(vaultPath: string, id: string, patch: TaskUpdate): TaskRecord {
	const tasks = readAllTasks(vaultPath);
	const idx = tasks.findIndex((t) => t.id === id);
	if (idx === -1) {
		throw new NotFoundError(`Task not found: ${id}`);
	}
	const prev = tasks[idx];
	const next: TaskRecord = {
		...prev,
		title: patch.title !== undefined ? patch.title.trim() || prev.title : prev.title,
		status: patch.status !== undefined ? normalizeStatus(patch.status) : prev.status,
		project: patch.project !== undefined ? patch.project.trim() : prev.project,
		tags: Array.isArray(patch.tags)
			? patch.tags.map((t) => String(t).trim()).filter(Boolean)
			: prev.tags,
		priority: patch.priority !== undefined ? normalizePriority(patch.priority) : prev.priority,
		due: patch.due !== undefined ? patch.due.trim() : (prev.due ?? ""),
		notes: patch.notes !== undefined ? patch.notes : prev.notes,
		updated: new Date().toISOString(),
	};
	tasks[idx] = next;
	writeAllTasks(vaultPath, tasks);
	return next;
}

export function deleteTask(vaultPath: string, id: string): TaskRecord {
	const tasks = readAllTasks(vaultPath);
	const idx = tasks.findIndex((t) => t.id === id);
	if (idx === -1) {
		throw new NotFoundError(`Task not found: ${id}`);
	}
	const [removed] = tasks.splice(idx, 1);
	writeAllTasks(vaultPath, tasks);
	return removed;
}
