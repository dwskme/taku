import { Database } from "bun:sqlite";
import { expect, spyOn, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openReadyDb } from "./db.ts";
import { generateStoryboard, renameMediaFile, renderMediaAsset, renderVisual } from "./labs.ts";
import { ensureVaultDirs } from "./vault.ts";

test("renderVisual saves source and returns structured status/note on invalid CLI source", () => {
	const dir = mkdtempSync(join(tmpdir(), "taku-labs-test-"));
	try {
		const res = renderVisual(dir, {
			tool: "d2",
			project: "qa-test",
			name: "broken-diagram",
			source: "a: {\n  shape: rectangle",
		});
		expect(res.source_path).toBe("media/qa-test/broken-diagram.d2");
		expect(["rendered", "saved_source_only"]).toContain(res.status);
		if (res.status === "saved_source_only" && typeof res.exit_code === "number") {
			expect(res.exit_code).not.toBe(0);
			expect(Boolean(res.stderr)).toBe(true);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("renderVisual passes --theme=200 to d2 when theme is ink (#74)", () => {
	const dir = mkdtempSync(join(tmpdir(), "taku-labs-d2-"));
	const vault = join(dir, "vault");
	ensureVaultDirs(vault);
	const spawnedCalls: string[][] = [];
	const whichSpy = spyOn(Bun, "which").mockImplementation(((bin: string) =>
		bin === "d2" ? "/usr/local/bin/d2" : null) as typeof Bun.which);
	const spawnSpy = spyOn(Bun, "spawnSync").mockImplementation(((cmd: string[]) => {
		spawnedCalls.push(cmd);
		const outPath = cmd[cmd.length - 1];
		writeFileSync(outPath, `<svg data-args="${cmd.join(" ")}"></svg>`, "utf8");
		return {
			exitCode: 0,
			stdout: new Uint8Array(),
			stderr: new Uint8Array(),
			success: true,
		} as unknown as ReturnType<typeof Bun.spawnSync>;
	}) as unknown as typeof Bun.spawnSync);

	try {
		const inkRes = renderVisual(vault, {
			tool: "d2",
			project: "qa-d2",
			name: "arch-ink",
			source: "a -> b",
			theme: "ink",
		});
		expect(inkRes.status).toBe("rendered");
		expect(spawnedCalls[0]?.slice(0, 2)).toEqual(["d2", "--theme=200"]);

		const paperRes = renderVisual(vault, {
			tool: "d2",
			project: "qa-d2",
			name: "arch-paper",
			source: "a -> b",
			theme: "paper",
		});
		expect(paperRes.status).toBe("rendered");
		expect(spawnedCalls[1]?.[0]).toBe("d2");
		expect(spawnedCalls[1]).not.toContain("--theme=200");
	} finally {
		spawnSpy.mockRestore();
		whichSpy.mockRestore();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("generateStoryboard separates narration comments from explicit Type commands and emits echo fallback (#74)", () => {
	const vault = mkdtempSync(join(tmpdir(), "taku-labs-tape-"));
	ensureVaultDirs(vault);
	try {
		const withCmds = generateStoryboard(vault, {
			project: "tape-proj",
			title: "Taku Demo",
			mode: "gif",
			beats: [
				{ time: "0-5s", label: "Hook", copy: "Narrate the problem here", cmd: "bun run check" },
				{ time: "5-15s", label: "Outro", copy: "Narrate only without cmd" },
			],
		});
		const tapeWithCmds = readFileSync(join(vault, withCmds.tape_path), "utf8");
		expect(tapeWithCmds).toContain("# [0-5s Hook] Narrate the problem here");
		expect(tapeWithCmds).toContain('Type "bun run check"');
		expect(tapeWithCmds).toContain("# [5-15s Outro] Narrate only without cmd");
		expect(tapeWithCmds).not.toContain('Type "Narrate only without cmd"');

		const noCmds = generateStoryboard(vault, {
			project: "tape-fallback",
			title: "Silent Title",
			mode: "gif",
			beats: [{ time: "0-10s", label: "Intro", copy: "Just talking" }],
		});
		const tapeNoCmds = readFileSync(join(vault, noCmds.tape_path), "utf8");
		expect(tapeNoCmds).toContain("# [0-10s Intro] Just talking");
		expect(tapeNoCmds).toContain("Type \"echo 'Silent Title'\"");
	} finally {
		rmSync(vault, { recursive: true, force: true });
	}
});

test("renderMediaAsset records missing_cli, missing input, and ok job_runs (#74)", () => {
	const dir = mkdtempSync(join(tmpdir(), "taku-media-render-"));
	const vault = join(dir, "vault");
	ensureVaultDirs(vault);
	const db: Database = openReadyDb(join(vault, ".taku", "index.db"));
	let whichImpl: string | null = null;
	const whichSpy = spyOn(Bun, "which").mockImplementation((() => whichImpl) as typeof Bun.which);
	const spawnSpy = spyOn(Bun, "spawnSync").mockImplementation(((
		cmd: string[],
		opts?: { cwd?: string },
	) => {
		const cwd = opts?.cwd ?? vault;
		if (cmd[0] === "vhs") {
			const outIdx = cmd.indexOf("-o");
			const outName = outIdx >= 0 ? cmd[outIdx + 1] : "demo.gif";
			writeFileSync(join(cwd, outName), "GIF89a");
		} else if (cmd[0] === "ffmpeg") {
			const outName = cmd[cmd.length - 1];
			writeFileSync(join(cwd, outName), "MP4DATA");
		}
		return {
			exitCode: 0,
			stdout: new Uint8Array(),
			stderr: new TextEncoder().encode("rendered ok"),
			success: true,
		} as unknown as ReturnType<typeof Bun.spawnSync>;
	}) as unknown as typeof Bun.spawnSync);

	try {
		// 1. Missing CLI records failed job_runs row and returns missing_cli
		whichImpl = null;
		const missingCli = renderMediaAsset(vault, db, {
			project: "demo",
			tool: "vhs",
		});
		expect(missingCli.ok).toBe(false);
		expect(missingCli.status).toBe("missing_cli");
		expect(missingCli.install_hint).toBe("brew install vhs");
		expect(missingCli.job.status).toBe("failed");

		// 2. Installed CLI, missing input file -> failed + job_runs recorded
		whichImpl = "/usr/local/bin/vhs";
		const missingInput = renderMediaAsset(vault, db, {
			project: "demo",
			tool: "vhs",
			input_file: "demo.tape",
		});
		expect(missingInput.ok).toBe(false);
		expect(missingInput.status).toBe("failed");
		expect(missingInput.error).toContain("Input file not found");
		expect(missingInput.job.status).toBe("failed");

		// 3. Valid input file -> rendered + job_runs ok
		const mediaDir = join(vault, "media", "demo");
		mkdirSync(mediaDir, { recursive: true });
		writeFileSync(join(mediaDir, "demo.tape"), "Output demo.gif\nSleep 1s\n", "utf8");

		const okRes = renderMediaAsset(vault, db, {
			project: "demo",
			tool: "vhs",
			input_file: "demo.tape",
			output_file: "demo.gif",
		});
		expect(okRes.ok).toBe(true);
		expect(okRes.status).toBe("rendered");
		expect(okRes.output_path).toBe("media/demo/demo.gif");
		expect(okRes.job.status).toBe("ok");
		expect(existsSync(join(vault, "media", "demo", "demo.gif"))).toBe(true);

		const jobsCount = db.query("SELECT COUNT(*) as cnt FROM job_runs;").get() as { cnt: number };
		expect(jobsCount.cnt).toBe(3);
	} finally {
		spawnSpy.mockRestore();
		whichSpy.mockRestore();
		db.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test("renameMediaFile renames safely, rejects collisions and path traversal", () => {
	const vault = mkdtempSync(join(tmpdir(), "taku-media-rename-"));
	try {
		const mediaDir = join(vault, "media", "demo");
		mkdirSync(mediaDir, { recursive: true });
		writeFileSync(join(mediaDir, "clip.mp4"), "video-bytes", "utf8");
		writeFileSync(join(mediaDir, "taken.mp4"), "other-bytes", "utf8");

		const ok = renameMediaFile(vault, "demo", "clip.mp4", "launch-clip.mp4");
		expect(ok.path).toBe("media/demo/launch-clip.mp4");
		expect(existsSync(join(mediaDir, "clip.mp4"))).toBe(false);
		expect(existsSync(join(mediaDir, "launch-clip.mp4"))).toBe(true);

		expect(() => renameMediaFile(vault, "demo", "launch-clip.mp4", "taken.mp4")).toThrow(
			/already exists/i,
		);
		expect(() => renameMediaFile(vault, "demo", "launch-clip.mp4", "../escape.mp4")).toThrow();
	} finally {
		rmSync(vault, { recursive: true, force: true });
	}
});
