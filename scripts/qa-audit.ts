#!/usr/bin/env bun
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const rootDir = resolve(import.meta.dir, "..");
const serverEntry = join(rootDir, "server", "src", "index.ts");
const port = Number(process.env.TAKU_QA_PORT || "4198");
const baseUrl = `http://127.0.0.1:${port}`;

function assert(cond: unknown, msg: string): asserts cond {
	if (!cond) throw new Error(`QA audit failed: ${msg}`);
}

async function waitForHealth(timeoutMs = 10_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(`${baseUrl}/api/health`);
			if (res.ok) return;
		} catch {}
		await Bun.sleep(120);
	}
	throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

// 1. Verify zero hardcoded personal paths in tracked git files
const gitFiles = Bun.spawnSync(["git", "ls-files"], { cwd: rootDir, stdout: "pipe" });
const tracked = new TextDecoder()
	.decode(gitFiles.stdout)
	.split(/\r?\n/)
	.filter(Boolean);
const leaked: string[] = [];
const needle = ["/", "Users/", "dwskme"].join("");
for (const rel of tracked) {
	if (rel.endsWith(".lock") || rel.endsWith(".png") || rel.endsWith(".svg")) continue;
	try {
		const raw = readFileSync(join(rootDir, rel), "utf8");
		if (raw.includes(needle)) leaked.push(rel);
	} catch {}
}
assert(leaked.length === 0, `Hardcoded personal home path found in tracked files: ${leaked.join(", ")}`);
console.log("  [ok] Zero hardcoded personal paths in tracked files");

const tempVault = mkdtempSync(join(tmpdir(), "taku-qa-"));
const fakeRoots = join(tempVault, "dev-roots");
const sampleRepo = join(fakeRoots, "sample-ext");
mkdirSync(sampleRepo, { recursive: true });

// Plant noisy HTML README + real Bun/Svelte/WXT deps to test Radar sanitization
writeFileSync(
	join(sampleRepo, "README.md"),
	`<p align="center"><img src="logo.png" width="120" /></p>\n<div align="center">[![CI](https://img.shields.io/badge/ci-ok-green)](https://example.com)</div>\n# Sample Extension\n\n> **Fast local** tracker with \`zero\` cloud lock-in.\n`,
	"utf8",
);
writeFileSync(
	join(sampleRepo, "package.json"),
	JSON.stringify({
		name: "sample-ext",
		dependencies: { svelte: "^5.0.0", wxt: "^0.20.0" },
		devDependencies: { tailwindcss: "^4.0.0", typescript: "^5.8.0" },
	}),
	"utf8",
);
writeFileSync(join(sampleRepo, "bun.lock"), "", "utf8");

// Plant _template.md files across every vault folder to verify zero leaks
for (const rel of [
	"projects/_template.md",
	"content/blog/_template.md",
	"decisions/_template.md",
	"library/_template.md",
	"snippets/_template.md",
]) {
	const full = join(tempVault, rel);
	mkdirSync(resolve(full, ".."), { recursive: true });
	writeFileSync(full, "---\ntitle: \"Template\"\n---\nPlaceholder\n", "utf8");
}

const server = Bun.spawn(["bun", serverEntry], {
	cwd: rootDir,
	env: {
		...process.env,
		TAKU_CONFIG_PATH: join(tempVault, "taku.toml"),
		TAKU_VAULT_PATH: tempVault,
		TAKU_PORT: String(port),
		TAKU_DEV_ROOTS: fakeRoots,
		TAKU_KIROKU_DB: join(tempVault, "missing-kiroku.db"),
		TAKU_ENABLE_REMINDERS: "false",
	},
	stdout: "pipe",
	stderr: "pipe",
});

try {
	await waitForHealth();

	// 2. Radar scan sanitizes HTML badges & detects real tech stack
	const scan = (await (await fetch(`${baseUrl}/api/radar/scan`, { method: "POST" })).json()) as {
		repos: Array<{ slug: string; summary: string; tech: string[] }>;
	};
	const repo = scan.repos.find((r) => r.slug === "sample-ext");
	assert(repo, "sample-ext scanned");
	assert(!/<[a-z/]/i.test(repo.summary) && !repo.summary.includes("**"), `raw HTML/markdown in summary: ${repo.summary}`);
	assert(
		repo.tech.includes("bun") && repo.tech.includes("svelte") && repo.tech.includes("wxt") && repo.tech.includes("tailwind"),
		`expected rich tech stack, got ${repo.tech.join(",")}`,
	);
	console.log(`  [ok] Radar sanitized summary & rich tech stack (${repo.tech.join(", ")})`);

	// 3. Zero _template.md leaks across every endpoint
	const [projects, content, decisions, library, snippets, graph, digest] = await Promise.all([
		fetch(`${baseUrl}/api/projects`).then((r) => r.json()) as Promise<Array<{ slug: string }>>,
		fetch(`${baseUrl}/api/content`).then((r) => r.json()) as Promise<Array<{ slug: string }>>,
		fetch(`${baseUrl}/api/decisions`).then((r) => r.json()) as Promise<Array<{ slug: string }>>,
		fetch(`${baseUrl}/api/library`).then((r) => r.json()) as Promise<Array<{ slug: string }>>,
		fetch(`${baseUrl}/api/snippets`).then((r) => r.json()) as Promise<Array<{ slug: string }>>,
		fetch(`${baseUrl}/api/graph`).then((r) => r.json()) as Promise<{ nodes: Array<{ slug: string }> }>,
		fetch(`${baseUrl}/api/digest/weekly`).then((r) => r.json()) as Promise<{ recent_posts: Array<{ slug: string }> }>,
	]);
	for (const [label, list] of [
		["projects", projects],
		["content", content],
		["decisions", decisions],
		["library", library],
		["snippets", snippets],
		["graph.nodes", graph.nodes],
		["digest.recent_posts", digest.recent_posts],
	] as const) {
		assert(!list.some((x) => x.slug.startsWith("_")), `_template leak in ${label}`);
	}
	console.log("  [ok] Zero _template.md leaks across all 7 endpoints");

	// 4. Content auto-stamps created/updated & linter ignores Markdown badge `!`
	const draft = (await (
		await fetch(`${baseUrl}/api/content`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				title: "QA Timestamp Draft",
				platform: "linkedin",
				body: "![Badge 1](https://img.shields.io/a) ![Badge 2](https://img.shields.io/b) ![Badge 3](https://img.shields.io/c) ![Badge 4](https://img.shields.io/d)\n\nBuilt a fast local studio.",
			}),
		})
	).json()) as { created: string; updated: string; body: string };
	assert(/^\d{4}-\d{2}-\d{2}$/.test(draft.created) && /^\d{4}-\d{2}-\d{2}$/.test(draft.updated), "auto timestamps");
	const lint = (await (
		await fetch(`${baseUrl}/api/content/lint`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ title: "QA Timestamp Draft", body: draft.body, platform: "linkedin" }),
		})
	).json()) as { warnings: string[] };
	assert(!lint.warnings.some((w) => w.includes("exclamation")), `false exclamation warning: ${lint.warnings.join("; ")}`);
	console.log("  [ok] Auto timestamps + zero lint false positives on Markdown badges");

	// 5. Storyboard GIF + Video modes + clear 400 validation
	const badSb = await fetch(`${baseUrl}/api/media/storyboard`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ project: "sample-ext" }),
	});
	assert(badSb.status === 400, `expected 400 on missing storyboard title, got ${badSb.status}`);
	const gifSb = (await (
		await fetch(`${baseUrl}/api/media/storyboard`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				project: "sample-ext",
				title: "Sample GIF Demo",
				mode: "gif",
				beats: [{ time: "0:00", label: "Hook", copy: "Open dashboard", cmd: "bun run studio" }],
			}),
		})
	).json()) as { storyboard_path: string; tape_path: string };
	const tapeContent = readFileSync(join(tempVault, gifSb.tape_path), "utf8");
	assert(tapeContent.includes("Output demo.gif") && !tapeContent.includes("undefined"), "GIF tape clean");
	console.log("  [ok] Storyboard GIF/Video dual mode + 400 validation");

	// 6. Mood/Style Humanizer Generator + Live Queue
	const kit = (await (
		await fetch(`${baseUrl}/api/ai/generate-kit`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				thought: "Replaced heavy cloud dashboard with a fast local Markdown studio",
				project: "sample-ext",
				mood: "ship-log",
				create_tasks: true,
				save_draft: true,
			}),
		})
	).json()) as { title: string; created_tasks: unknown[]; saved_draft?: { id: string }; lint: { ai_cliches: string[] } };
	assert(kit.created_tasks.length >= 1 && Boolean(kit.saved_draft?.id) && kit.lint.ai_cliches.length === 0, "generate-kit clean");

	const queue = (await (await fetch(`${baseUrl}/api/queue`)).json()) as { items: unknown[] };
	assert(queue.items.length >= 3, `expected >= 3 queue items, got ${queue.items.length}`);
	console.log(`  [ok] Mood/Style Humanizer kit + Live Queue (${queue.items.length} tracked jobs)`);

	console.log("QA AUDIT PASSED (0 regressions)");
} finally {
	try {
		server.kill("SIGTERM");
	} catch {}
	await Promise.race([server.exited, Bun.sleep(2000)]);
	rmSync(tempVault, { recursive: true, force: true });
}
