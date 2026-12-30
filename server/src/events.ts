export interface StudioEvent {
	type: string;
	data: Record<string, unknown>;
	timestamp: string;
}

type EventListener = (event: StudioEvent) => void;

const listeners = new Set<EventListener>();

export function emitEvent(type: string, data: Record<string, unknown> = {}): void {
	const event: StudioEvent = {
		type,
		data,
		timestamp: new Date().toISOString(),
	};
	for (const listener of listeners) {
		try {
			listener(event);
		} catch {
			// Ignore broken subscriber callbacks.
		}
	}
}

export function subscribeEvents(listener: EventListener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
