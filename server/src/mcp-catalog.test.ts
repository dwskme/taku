import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MCP_PLAYBOOKS, MCP_TOOLS } from "./mcp-catalog.ts";

test("MCP catalog matches server/src/mcp.ts registrations 1-for-1", () => {
	const src = readFileSync(join(import.meta.dir, "mcp.ts"), "utf8");
	const toolMatches = [...src.matchAll(/server\.registerTool\(\s*"([^"]+)"/g)].map((m) => m[1]);
	const promptMatches = [...src.matchAll(/server\.registerPrompt\(\s*"([^"]+)"/g)].map((m) => m[1]);

	const catalogTools = MCP_TOOLS.map((t) => t.name);
	const catalogPlaybooks = MCP_PLAYBOOKS.map((p) => p.name);

	expect(toolMatches.length).toBe(28);
	expect(promptMatches.length).toBe(4);
	expect(catalogTools.sort()).toEqual([...toolMatches].sort());
	expect(catalogPlaybooks.sort()).toEqual([...promptMatches].sort());
});
