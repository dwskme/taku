import { MCP_TOOLS } from "./mcp-catalog.ts";

export type McpPermissionTier = "read" | "local-write" | "external-gated";

export function getToolPermissionTier(toolName: string): McpPermissionTier {
	const name = toolName.toLowerCase();
	if (
		name.includes("publish") ||
		name.includes("release") ||
		name.includes("github_issue") ||
		name.includes("webhook") ||
		name.includes("approve")
	) {
		return "external-gated";
	}
	if (
		name.includes("create") ||
		name.includes("update") ||
		name.includes("write") ||
		name.includes("delete") ||
		name.includes("manage") ||
		name.includes("render") ||
		name.includes("scan") ||
		name.includes("sync")
	) {
		return "local-write";
	}
	return "read";
}

export const MCP_PERMISSION_SUMMARY = MCP_TOOLS.map((t) => ({
	name: t.name,
	category: t.category,
	tier: getToolPermissionTier(t.name),
}));
