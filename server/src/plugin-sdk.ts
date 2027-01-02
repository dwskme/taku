import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseToml } from "smol-toml";
import { BadRequestError } from "./vault.ts";

export interface PluginTemplateHint {
	name: string;
	description: string;
	prompt: string;
}

export interface PluginExample {
	label: string;
	input: string;
}

export interface TakuPluginManifest {
	id: string;
	name: string;
	version: string;
	kind: string;
	description: string;
	command?: string;
	args?: string[];
	hints: string[];
	templates: PluginTemplateHint[];
	examples: PluginExample[];
}

export interface MediaRendererContract {
	id: string;
	kind: "image" | "diagram" | "video" | "audio";
	extensions: string[];
	local_only: boolean;
	binary: string;
	template_hint: string;
}

export function parsePluginToml(tomlText: string): TakuPluginManifest {
	let raw: Record<string, unknown>;
	try {
		raw = parseToml(tomlText) as Record<string, unknown>;
	} catch (err) {
		throw new BadRequestError(
			`Invalid TOML manifest: ${err instanceof Error ? err.message : "parse error"}`,
		);
	}

	const id = typeof raw.id === "string" ? raw.id.trim() : "";
	const name = typeof raw.name === "string" ? raw.name.trim() : "";
	const version = typeof raw.version === "string" ? raw.version.trim() : "";

	if (!id || !/^[a-z0-9][a-z0-9_-]*$/i.test(id)) {
		throw new BadRequestError("Plugin manifest requires a valid 'id'");
	}
	if (!name) throw new BadRequestError("Plugin manifest requires 'name'");
	if (!version) throw new BadRequestError("Plugin manifest requires 'version'");

	const hints = Array.isArray(raw.hints)
		? raw.hints.map((h) => String(h).trim()).filter(Boolean)
		: [];
	const templates = Array.isArray(raw.templates)
		? raw.templates
				.filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === "object")
				.map((t) => ({
					name: String(t.name ?? "").trim(),
					description: String(t.description ?? "").trim(),
					prompt: String(t.prompt ?? "").trim(),
				}))
				.filter((t) => t.name && t.prompt)
		: [];
	const examples = Array.isArray(raw.examples)
		? raw.examples
				.filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === "object")
				.map((e) => ({
					label: String(e.label ?? "").trim(),
					input: String(e.input ?? "").trim(),
				}))
				.filter((e) => e.label && e.input)
		: [];

	return {
		id,
		name,
		version,
		kind: typeof raw.kind === "string" && raw.kind.trim() ? raw.kind.trim() : "plugin",
		description: typeof raw.description === "string" ? raw.description.trim() : "",
		command: typeof raw.command === "string" ? raw.command.trim() : undefined,
		args: Array.isArray(raw.args) ? raw.args.map((a) => String(a)) : undefined,
		hints,
		templates,
		examples,
	};
}

export function renderStarterPluginToml(id: string, name: string): string {
	return `id = "${id}"
name = "${name}"
version = "0.1.0"
kind = "adapter"
description = "Local-first Taku plugin manifest."
hints = ["Prefer local CLI execution before remote calls.", "Keep outputs concise and Markdown-ready."]

[[templates]]
name = "default"
description = "Zero-guess starter prompt for agents."
prompt = "Run ${id} using the provided context and return structured Markdown."

[[examples]]
label = "Quick run"
input = "Summarize the latest changes into 3 bullets."
`;
}

export function listTomlPlugins(vaultPath: string): TakuPluginManifest[] {
	const dir = join(vaultPath, "plugins");
	if (!existsSync(dir)) return [];
	const manifests: TakuPluginManifest[] = [];
	for (const file of readdirSync(dir)
		.filter((f) => f.endsWith(".toml"))
		.sort()) {
		try {
			const raw = readFileSync(join(dir, file), "utf8");
			manifests.push(parsePluginToml(raw));
		} catch {
			// skip malformed manifests in listing
		}
	}
	return manifests;
}
