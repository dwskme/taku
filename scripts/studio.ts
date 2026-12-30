#!/usr/bin/env bun
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const rootDir = resolve(import.meta.dir, "..");
const backendDir = join(rootDir, "backend");
const bloodBin = process.env.BLOOD_BIN || join(homedir(), ".blood", "bin", "blood");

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

const apiProc = Bun.spawn([bloodBin, "run"], {
	cwd: backendDir,
	env: process.env,
	stdout: "pipe",
	stderr: "pipe",
});

const webProc = Bun.spawn(["bun", "run", "--cwd", "web", "dev"], {
	cwd: rootDir,
	env: process.env,
	stdout: "pipe",
	stderr: "pipe",
});

let shuttingDown = false;
function shutdown(signal: NodeJS.Signals | number = "SIGTERM") {
	if (shuttingDown) return;
	shuttingDown = true;
	const sig = typeof signal === "string" ? signal : "SIGTERM";
	try {
		apiProc.kill(sig);
	} catch {}
	try {
		webProc.kill(sig);
	} catch {}
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

void pipePrefixed(apiProc.stdout, "[api]", process.stdout);
void pipePrefixed(apiProc.stderr, "[api]", process.stderr);
void pipePrefixed(webProc.stdout, "[web]", process.stdout);
void pipePrefixed(webProc.stderr, "[web]", process.stderr);

const firstExit = await Promise.race([
	apiProc.exited.then((code) => ({ name: "api", code })),
	webProc.exited.then((code) => ({ name: "web", code })),
]);

if (!shuttingDown) {
	process.stderr.write(`[studio] ${firstExit.name} exited (${firstExit.code}); stopping sibling\n`);
	shutdown("SIGTERM");
}

await Promise.allSettled([apiProc.exited, webProc.exited]);
process.exit(shuttingDown ? 0 : firstExit.code);
