import { describe, expect, test } from "bun:test";
import { evaluatePlaybookDecision, runWithWatchdog } from "./playbooks.ts";

describe("deterministic playbooks & watchdog", () => {
	test("routes Yes/No decisions deterministically", () => {
		const res = evaluatePlaybookDecision("ship-launch-kit", {
			has_commits: true,
			generate_launch_kit: false,
		});
		expect(res.next_action).toBe("revise_draft_hooks");
		expect(res.requires_approval).toBe(true);
		expect(res.path).toEqual(["has_commits:yes", "generate_launch_kit:no"]);

		const noCommits = evaluatePlaybookDecision("ship-launch-kit", { has_commits: false });
		expect(noCommits.next_action).toBe("abort_no_changes");
	});

	test("watchdog completes fast commands and kills hung commands", async () => {
		const fast = await runWithWatchdog(["echo", "ok"], 2000);
		expect(fast.ok).toBe(true);
		expect(fast.timed_out).toBe(false);
		expect(fast.stdout).toBe("ok");

		const slow = await runWithWatchdog(["sleep", "5"], 120);
		expect(slow.ok).toBe(false);
		expect(slow.timed_out).toBe(true);
	});
});
