import { emitEvent } from "./events.ts";

export type QueueKind = "ai" | "cli" | "visual" | "media" | "sync";
export type QueueStatus = "queued" | "running" | "done" | "error";

export interface QueueItem {
	id: string;
	kind: QueueKind;
	title: string;
	project?: string;
	status: QueueStatus;
	started_at: string;
	finished_at?: string;
	detail?: string;
}

const MAX_QUEUE_ITEMS = 60;
const queueItems: QueueItem[] = [];

function activeCount(): number {
	return queueItems.filter((i) => i.status === "queued" || i.status === "running").length;
}

function broadcast(item: QueueItem): void {
	emitEvent("queue.updated", { item, active_count: activeCount() });
}

export function startQueueJob(input: {
	kind: QueueKind;
	title: string;
	project?: string;
	detail?: string;
}): QueueItem {
	const item: QueueItem = {
		id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
		kind: input.kind,
		title: input.title,
		...(input.project ? { project: input.project } : {}),
		status: "running",
		started_at: new Date().toISOString(),
		...(input.detail ? { detail: input.detail } : {}),
	};
	queueItems.unshift(item);
	if (queueItems.length > MAX_QUEUE_ITEMS) {
		queueItems.length = MAX_QUEUE_ITEMS;
	}
	broadcast(item);
	return item;
}

export function finishQueueJob(id: string, detail?: string): QueueItem | null {
	const item = queueItems.find((q) => q.id === id);
	if (!item) return null;
	item.status = "done";
	item.finished_at = new Date().toISOString();
	if (detail !== undefined) item.detail = detail;
	broadcast(item);
	return item;
}

export function failQueueJob(id: string, detail: string): QueueItem | null {
	const item = queueItems.find((q) => q.id === id);
	if (!item) return null;
	item.status = "error";
	item.finished_at = new Date().toISOString();
	item.detail = detail;
	broadcast(item);
	return item;
}

export function listQueue(): { items: QueueItem[]; active_count: number } {
	return {
		items: [...queueItems],
		active_count: activeCount(),
	};
}
