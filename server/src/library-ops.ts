import type { Database } from "bun:sqlite";
import { searchRecords, upsertRecord } from "./db.ts";
import { buildVaultGraph } from "./graph.ts";
import type { LibraryNote, SearchHit } from "./types.ts";
import { BadRequestError, libraryNoteToVaultRecord, sanitizeSlug, writeLibraryNote } from "./vault.ts";

export interface HybridSearchResult {
	query: string;
	engine: "fts5" | "qmd+fts5";
	qmd_available: boolean;
	hits: SearchHit[];
}

export interface GraphStatsResult {
	nodes: number;
	edges: number;
	top_nodes: Array<{ id: string; label: string; degree: number }>;
}

export function hybridSearchLibrary(
	db: Database,
	query: string,
	limit = 20,
): HybridSearchResult {
	const qmdAvailable = Boolean(Bun.which("qmd"));
	const hits = searchRecords(db, query, limit);
	return {
		query,
		engine: qmdAvailable ? "qmd+fts5" : "fts5",
		qmd_available: qmdAvailable,
		hits,
	};
}

export function summarizeGraphStats(vaultPath: string): GraphStatsResult {
	const graph = buildVaultGraph(vaultPath);
	const degree = new Map<string, number>();
	for (const edge of graph.edges) {
		degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
		degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
	}
	const topNodes = graph.nodes
		.map((n) => ({
			id: n.id,
			label: n.title,
			degree: degree.get(n.id) ?? 0,
		}))
		.sort((a, b) => b.degree - a.degree)
		.slice(0, 8);

	return {
		nodes: graph.nodes.length,
		edges: graph.edges.length,
		top_nodes: topNodes,
	};
}

export function ingestPlainTextToLibrary(
	vaultPath: string,
	db: Database,
	input: { title: string; source_url?: string; text: string; tags?: string[] },
): LibraryNote {
	const title = input.title.trim();
	const text = input.text.trim();
	if (!title) throw new BadRequestError("Note title is required");
	if (!text) throw new BadRequestError("Note text is required");

	const slug = sanitizeSlug(title);
	const date = new Date().toISOString().slice(0, 10);
	const body = input.source_url?.trim() ? `Source: ${input.source_url.trim()}\n\n${text}` : text;
	const note: LibraryNote = {
		slug,
		title,
		status: "active",
		updated: date,
		tags: Array.isArray(input.tags)
			? input.tags.map((t) => String(t).trim()).filter(Boolean)
			: ["ingested"],
		body,
		path: `library/${slug}.md`,
	};
	writeLibraryNote(vaultPath, note);
	upsertRecord(db, libraryNoteToVaultRecord(note));
	return note;
}
