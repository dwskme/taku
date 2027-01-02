#!/usr/bin/env bun
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const rootDir = resolve(import.meta.dir, "..");
if (
	!existsSync(join(rootDir, "server", "node_modules")) ||
	!existsSync(join(rootDir, "web", "node_modules"))
) {
	process.stderr.write("[studio] Missing dependencies. Run: bun run setup\n");
	process.exit(1);
}
const serverEntry = join(rootDir, "server", "src", "index.ts");
const port = process.env.TAKU_PORT || "4177";
const apiBase = `http://127.0.0.1:${port}`;

async function isBackendHealthy(): Promise<boolean> {
	try {
		const res = await fetch(`${apiBase}/api/health`, {
			signal: AbortSignal.timeout(500),
		});
		if (!res.ok) return false;
		const data = (await res.json()) as { ok?: boolean };
		return data?.ok === true;
	} catch {
		return false;
	}
}

async function pipePrefixed(
	stream: ReadableStream<Uint8Array> | null,
	prefix: string,
	target: NodeJS.WriteStream,
) {
	if (!stream) return;
	const reader = stream.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	try {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split("\n");
			buffer = lines.pop() ?? "";
			for (const line of lines) {
				target.write(`${prefix} ${line}\n`);
			}
		}
		if (buffer.length > 0) {
			target.write(`${prefix} ${buffer}\n`);
		}
	} catch {
		// Stream closed on shutdown.
	}
}

const childEnv = {
	...process.env,
	TAKU_PORT: port,
	TAKU_API_PORT: port,
	VITE_API_TARGET: process.env.VITE_API_TARGET || apiBase,
};

const reuseApi = await isBackendHealthy();
const startedAt = Date.now();
let apiProc: ReturnType<typeof Bun.spawn> | null = null;

if (reuseApi) {
	process.stdout.write(`[studio] reusing running taku-server on ${apiBase}\n`);
} else {
	process.stdout.write(`[studio] starting API (${apiBase}) + Web (http://localhost:5173)\n`);
	apiProc = Bun.spawn(["bun", serverEntry], {
		cwd: rootDir,
		env: childEnv,
		stdout: "pipe",
		stderr: "pipe",
	});
}

const webProc = Bun.spawn(["bun", "run", "--cwd", "web", "dev"], {
	cwd: rootDir,
	env: childEnv,
	stdout: "pipe",
	stderr: "pipe",
});

let shuttingDown = false;
function shutdown(signal: NodeJS.Signals | number = "SIGTERM") {
	if (shuttingDown) return;
	shuttingDown = true;
	const sig = typeof signal === "string" ? signal : "SIGTERM";
	if (apiProc) {
		try {
			apiProc.kill(sig);
		} catch {}
	}
	try {
		webProc.kill(sig);
	} catch {}
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

if (apiProc) {
	void pipePrefixed(apiProc.stdout, "[api]", process.stdout);
	void pipePrefixed(apiProc.stderr, "[api]", process.stderr);
}
void pipePrefixed(webProc.stdout, "[web]", process.stdout);
void pipePrefixed(webProc.stderr, "[web]", process.stderr);

const racers = [webProc.exited.then((code) => ({ name: "web", code }))];
if (apiProc) {
	racers.push(apiProc.exited.then((code) => ({ name: "api", code })));
}

const firstExit = await Promise.race(racers);

if (!shuttingDown) {
	process.stderr.write(`[studio] ${firstExit.name} exited (${firstExit.code}); stopping sibling\n`);
	if (firstExit.name === "api" && firstExit.code !== 0 && Date.now() - startedAt < 15_000) {
		process.stderr.write(
			`[studio] hint: Port ${port} may be in use — check lsof -i :${port} or set TAKU_PORT\n`,
		);
	}
	shutdown("SIGTERM");
}

await Promise.allSettled([
	...(apiProc ? [apiProc.exited] : []),
	webProc.exited,
]);
process.exit(shuttingDown ? 0 : firstExit.code);
