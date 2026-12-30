#!/usr/bin/env bun
import { getToolSpec, probeAllTools, probeTool, TOOL_SPECS } from "../server/src/tools.ts";

const args = process.argv.slice(2);
const installAll = args.includes("--all");
const requested = args.filter((a) => !a.startsWith("-"));

function printStatusTable() {
	const statuses = probeAllTools();
	console.log("Taku Optional CLI Toolbelt:\n");
	for (const t of statuses) {
		const mark = t.installed ? "[installed]" : "[missing]  ";
		const detail = t.installed ? t.path : `install: ${t.install_cmd}`;
		console.log(`  ${mark} ${t.name.padEnd(11)} (${t.category.padEnd(10)}) ${detail}`);
	}
	console.log(
		"\nUsage:\n  bun run setup:tools                  # inspect status\n  bun run setup:tools -- d2 typst      # install specific tools\n  bun run setup:tools -- --all         # install all missing tools",
	);
}

if (!installAll && requested.length === 0) {
	printStatusTable();
	process.exit(0);
}

const targets = installAll
	? TOOL_SPECS.filter((s) => !probeTool(s).installed)
	: requested.map((name) => {
			const spec = getToolSpec(name);
			if (!spec) {
				console.error(
					`Unknown tool '${name}'. Allowed: ${TOOL_SPECS.map((t) => t.name).join(", ")}`,
				);
				process.exit(1);
			}
			return spec;
		});

if (targets.length === 0) {
	console.log("All optional CLI tools are already installed.");
	process.exit(0);
}

let failed = 0;
for (const spec of targets) {
	const installer = spec.installArgs[0];
	if (!Bun.which(installer)) {
		console.error(`[skip] ${spec.name}: '${installer}' not found on PATH`);
		failed += 1;
		continue;
	}
	console.log(`\n==> Installing ${spec.name}: ${spec.installCmd}`);
	const proc = Bun.spawn(spec.installArgs, {
		stdout: "inherit",
		stderr: "inherit",
	});
	const code = await proc.exited;
	if (code !== 0) {
		console.error(`[fail] ${spec.name} exited with code ${code}`);
		failed += 1;
	} else {
		console.log(`[ok] ${spec.name} installed`);
	}
}

process.exit(failed > 0 ? 1 : 0);
