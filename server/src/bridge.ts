import type { Database } from "bun:sqlite";
import { enqueueApproval } from "./db.ts";
import type { ApprovalItem } from "./types.ts";
import { BadRequestError } from "./vault.ts";

export interface PublisherAdapter {
	id: string;
	name: string;
	kind: "local" | "webhook" | "mcp-token";
	requires_approval: true;
	requires_token: boolean;
	hint: string;
}

export const PUBLISHER_ADAPTERS: PublisherAdapter[] = [
	{
		id: "site-mdx",
		name: "Local Site MDX",
		kind: "local",
		requires_approval: true,
		requires_token: false,
		hint: "Writes approved MDX straight into your configured site_root.",
	},
	{
		id: "generic-webhook",
		name: "Generic Webhook",
		kind: "webhook",
		requires_approval: true,
		requires_token: false,
		hint: "POST signed JSON payload to n8n, Zapier, or your own endpoint.",
	},
	{
		id: "postzebra",
		name: "PostZebra (opt-in token)",
		kind: "mcp-token",
		requires_approval: true,
		requires_token: true,
		hint: "Optional social scheduler MCP — only active when token is set.",
	},
	{
		id: "postiz",
		name: "Postiz (opt-in self-hosted)",
		kind: "mcp-token",
		requires_approval: true,
		requires_token: true,
		hint: "Self-hosted OSS social scheduler — connect via local URL + token.",
	},
];

export function queueBridgePublish(
	db: Database,
	input: { adapter_id: string; target: string; title: string; body: string },
	requestedBy = "ui",
): ApprovalItem {
	const adapter = PUBLISHER_ADAPTERS.find((a) => a.id === input.adapter_id);
	if (!adapter) {
		throw new BadRequestError(`Unknown publisher adapter: ${input.adapter_id}`);
	}
	if (!input.title.trim()) {
		throw new BadRequestError("Publish title is required");
	}
	return enqueueApproval(
		db,
		`bridge.${adapter.id}`,
		input.target.trim() || adapter.id,
		JSON.stringify({
			adapter_id: adapter.id,
			adapter_name: adapter.name,
			target: input.target.trim(),
			title: input.title.trim(),
			body: input.body,
		}),
		requestedBy,
	);
}
