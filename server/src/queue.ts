import { emitEvent } from "./events.ts";

export type QueueKind = "ai" | "cli" | "visual" | "media" | "sync";
export type QueueStatus =
	| "queued"
	| "running"
	| "awaiting_callback"
	| "verified_done"
	| "failed"
	| "canceled"
	| "timed_out";

export interface QueueItem {
	id: string;
	request_id: string;
	kind: QueueKind;
	title: string;
	project?: string;
	status: QueueStatus;
	started_at: string;
	finished_at?: string;
	duration_ms?: number;
	http_status?: number;
	exit_code?: number;
	artifact_path?: string;
	cancelable?: boolean;
	detail?: string;
}

export interface QueueFinishMeta {
	artifact_path?: string;
	exit_code?: number;
	http_status?: number;
}

const MAX_QUEUE_ITEMS = 60;
const queueItems: QueueItem[] = [];
const cancelHandlers = new Map<string, () => void>();

function isActiveStatus(status: QueueStatus): boolean {
	return status === "queued" || status === "running" || status === "awaiting_callback";
}

function activeCount(): number {
	return queueItems.filter((i) => isActiveStatus(i.status)).length;
}

function broadcast(item: QueueItem): void {
	emitEvent("queue.updated", { item, active_count: activeCount() });
}

function makeItem(
	status: "queued" | "running",
	input: { kind: QueueKind; title: string; project?: string; detail?: string },
): QueueItem {
	const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
	const item: QueueItem = {
		id: `q-${nonce}`,
		request_id: `req-${nonce}`,
		kind: input.kind,
		title: input.title,
		...(input.project ? { project: input.project } : {}),
		status,
		started_at: new Date().toISOString(),
		...(input.detail ? { detail: input.detail } : {}),
	};
	queueItems.unshift(item);
	if (queueItems.length > MAX_QUEUE_ITEMS) {
		const removed = queueItems.splice(MAX_QUEUE_ITEMS);
		for (const r of removed) cancelHandlers.delete(r.id);
	}
	broadcast(item);
	return item;
}

function computeDurationMs(item: QueueItem): number {
	const started = Date.parse(item.started_at);
	if (!Number.isFinite(started)) return 0;
	return Math.max(0, Date.now() - started);
}

export function enqueueQueueJob(input: {
	kind: QueueKind;
	title: string;
	project?: string;
	detail?: string;
}): QueueItem {
	return makeItem("queued", input);
}

export function startQueueJob(input: {
	kind: QueueKind;
	title: string;
	project?: string;
	detail?: string;
}): QueueItem {
	return makeItem("running", input);
}

export function registerJobCancel(id: string, fn: () => void): boolean {
	const item = queueItems.find((q) => q.id === id);
	if (!item) return false;
	cancelHandlers.set(id, fn);
	item.cancelable = true;
	broadcast(item);
	return true;
}

export function markAwaitingCallback(id: string, detail?: string): QueueItem | null {
	const item = queueItems.find((q) => q.id === id);
	if (!item) return null;
	item.status = "awaiting_callback";
	if (detail !== undefined) item.detail = detail;
	broadcast(item);
	return item;
}

export function finishQueueJob(
	id: string,
	detail?: string,
	meta?: QueueFinishMeta,
): QueueItem | null {
	const item = queueItems.find((q) => q.id === id);
	if (!item) return null;
	cancelHandlers.delete(id);
	item.status = "verified_done";
	item.cancelable = false;
	item.finished_at = new Date().toISOString();
	item.duration_ms = computeDurationMs(item);
	if (detail !== undefined) item.detail = detail;
	if (meta?.artifact_path !== undefined) item.artifact_path = meta.artifact_path;
	if (meta?.exit_code !== undefined) item.exit_code = meta.exit_code;
	if (meta?.http_status !== undefined) item.http_status = meta.http_status;
	broadcast(item);
	return item;
}

export function failQueueJob(
	id: string,
	detail: string,
	meta?: { exit_code?: number; http_status?: number },
): QueueItem | null {
	const item = queueItems.find((q) => q.id === id);
	if (!item) return null;
	cancelHandlers.delete(id);
	item.status = "failed";
	item.cancelable = false;
	item.finished_at = new Date().toISOString();
	item.duration_ms = computeDurationMs(item);
	item.detail = detail;
	if (meta?.exit_code !== undefined) item.exit_code = meta.exit_code;
	if (meta?.http_status !== undefined) item.http_status = meta.http_status;
	broadcast(item);
	return item;
}

export function cancelQueueJob(id: string, detail = "Canceled"): QueueItem | null {
	const item = queueItems.find((q) => q.id === id);
	if (!item) return null;
	const handler = cancelHandlers.get(id);
	cancelHandlers.delete(id);
	if (handler) {
		try {
			handler();
		} catch {}
	}
	item.status = "canceled";
	item.cancelable = false;
	item.finished_at = new Date().toISOString();
	item.duration_ms = computeDurationMs(item);
	item.detail = detail;
	broadcast(item);
	return item;
}

export function timeoutQueueJob(id: string, detail = "Timed out"): QueueItem | null {
	const item = queueItems.find((q) => q.id === id);
	if (!item) return null;
	const handler = cancelHandlers.get(id);
	cancelHandlers.delete(id);
	if (handler) {
		try {
			handler();
		} catch {}
	}
	item.status = "timed_out";
	item.cancelable = false;
	item.finished_at = new Date().toISOString();
	item.duration_ms = computeDurationMs(item);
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

export function clearQueue(): { ok: true; cleared: number; remaining: number } {
	const before = queueItems.length;
	const active = queueItems.filter((i) => isActiveStatus(i.status));
	queueItems.length = 0;
	queueItems.push(...active);
	const cleared = before - active.length;
	emitEvent("queue.updated", { cleared, active_count: activeCount() });
	return { ok: true, cleared, remaining: active.length };
}
