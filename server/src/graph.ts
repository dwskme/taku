import { scanVaultRecords } from "./vault.ts";

export interface GraphNode {
	id: string;
	title: string;
	kind: string;
	path: string;
	slug: string;
}

export interface GraphEdge {
	source: string;
	target: string;
	kind: "wikilink" | "project";
}

export interface VaultGraph {
	nodes: GraphNode[];
	edges: GraphEdge[];
	backlinks: Record<string, string[]>;
}

function slugFromPath(relPath: string): string {
	const leaf = relPath.split("/").pop() ?? relPath;
	return leaf.endsWith(".md") ? leaf.slice(0, -3) : leaf;
}

export function buildVaultGraph(vaultPath: string): VaultGraph {
	const records = scanVaultRecords(vaultPath);
	const nodes: GraphNode[] = records.map((rec) => ({
		id: rec.id,
		title: rec.title,
		kind: rec.kind,
		path: rec.path,
		slug: slugFromPath(rec.path),
	}));

	const lookup = new Map<string, GraphNode>();
	for (const node of nodes) {
		lookup.set(node.id.toLowerCase(), node);
		lookup.set(node.path.toLowerCase(), node);
		lookup.set(node.path.replace(/\.md$/i, "").toLowerCase(), node);
		lookup.set(node.slug.toLowerCase(), node);
		lookup.set(node.title.toLowerCase(), node);
	}

	const edgeKeys = new Set<string>();
	const edges: GraphEdge[] = [];
	const backlinkSets = new Map<string, Set<string>>();

	const addEdge = (source: GraphNode, target: GraphNode, kind: "wikilink" | "project") => {
		if (source.id === target.id) return;
		const key = `${source.id}->${target.id}:${kind}`;
		if (edgeKeys.has(key)) return;
		edgeKeys.add(key);
		edges.push({ source: source.id, target: target.id, kind });

		if (!backlinkSets.has(target.path)) backlinkSets.set(target.path, new Set());
		backlinkSets.get(target.path)!.add(source.path);
	};

	for (let i = 0; i < records.length; i++) {
		const rec = records[i];
		const sourceNode = nodes[i];

		// 1. [[wikilinks]] in body (supports [[target|alias]])
		const wikiMatches = rec.body.matchAll(/\[\[([^\]|#]+)(?:[#|][^\]]+)?\]\]/g);
		for (const m of wikiMatches) {
			const rawRef = m[1].trim().toLowerCase();
			if (!rawRef) continue;
			const target = lookup.get(rawRef);
			if (target) addEdge(sourceNode, target, "wikilink");
		}

		// 2. project: frontmatter reference
		try {
			const fm = JSON.parse(rec.frontmatter_json) as Record<string, unknown>;
			if (typeof fm.project === "string" && fm.project.trim()) {
				const projSlug = fm.project.trim().toLowerCase();
				const target = lookup.get(`project:${projSlug}`) ?? lookup.get(projSlug);
				if (target) addEdge(sourceNode, target, "project");
			}
		} catch {
			// Ignore invalid frontmatter JSON.
		}
	}

	const backlinks: Record<string, string[]> = {};
	for (const [targetPath, sources] of backlinkSets.entries()) {
		backlinks[targetPath] = Array.from(sources);
	}

	return { nodes, edges, backlinks };
}
