#!/usr/bin/env bun
import { createApp } from "./app.ts";
import { resolveConfig } from "./config.ts";
import { openReadyDb } from "./db.ts";
import { ensureVaultDirs, reindexVault, startVaultWatcher } from "./vault.ts";

const config = resolveConfig();

ensureVaultDirs(config.vaultPath);
const db = openReadyDb(config.dbPath);
reindexVault(db, config.vaultPath);

const watcher = startVaultWatcher(config.vaultPath, db);
const app = createApp(config, db);

const server = Bun.serve({
	hostname: config.host,
	port: config.port,
	fetch: app.fetch,
});

console.error(`taku-server (bun) listening on http://${config.host}:${server.port}`);

let shuttingDown = false;
async function shutdown() {
	if (shuttingDown) return;
	shuttingDown = true;
	try {
		await watcher.close();
	} catch {}
	try {
		server.stop();
	} catch {}
	try {
		db.close();
	} catch {}
	process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
