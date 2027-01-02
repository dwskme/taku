import { BadRequestError } from "./vault.ts";

export interface PlaybookStep {
	id: string;
	check: string;
	on_yes: string;
	on_no: string;
}

export interface PlaybookDefinition {
	id: string;
	name: string;
	description: string;
	requires_approval: boolean;
	steps: PlaybookStep[];
}

export const PLAYBOOK_CATALOG: PlaybookDefinition[] = [
	{
		id: "daily-triage",
		name: "Daily Triage (Max 3)",
		description: "Deterministic Yes/No plan capping focus at 3 items.",
		requires_approval: false,
		steps: [
			{
				id: "pending",
				check: "Are there pending approvals waiting?",
				on_yes: "review_approvals",
				on_no: "focus_cap",
			},
			{
				id: "focus_cap",
				check: "Are fewer than 3 focus items set today?",
				on_yes: "promote_high_task",
				on_no: "execute_focus",
			},
		],
	},
	{
		id: "ship-launch-kit",
		name: "Ship Launch Kit",
		description: "Turn recent commits into platform-distinct drafts with approval gate.",
		requires_approval: true,
		steps: [
			{
				id: "has_commits",
				check: "Are there new commits since the last tag?",
				on_yes: "generate_launch_kit",
				on_no: "abort_no_changes",
			},
			{
				id: "generate_launch_kit",
				check: "Did draft critique score pass (>= 70)?",
				on_yes: "queue_publish_approval",
				on_no: "revise_draft_hooks",
			},
		],
	},
	{
		id: "diagram-to-visual",
		name: "Diagram to Visual",
		description: "Render D2/Mermaid source locally with fallback to SVG source viewer.",
		requires_approval: false,
		steps: [
			{
				id: "cli_ready",
				check: "Is the local renderer CLI (d2/typst) installed?",
				on_yes: "render_local_artifact",
				on_no: "save_source_and_hint",
			},
		],
	},
	{
		id: "repo-to-site-sync",
		name: "Repo → Site Sync",
		description: "Approval-gated export of project README/MDX into site_root.",
		requires_approval: true,
		steps: [
			{
				id: "site_configured",
				check: "Is site_root configured in taku.toml?",
				on_yes: "queue_site_mdx_approval",
				on_no: "prompt_configure_site_root",
			},
		],
	},
];

export function evaluatePlaybookDecision(
	playbookId: string,
	answers: Record<string, boolean>,
): { playbook: string; path: string[]; next_action: string; requires_approval: boolean } {
	const playbook = PLAYBOOK_CATALOG.find((p) => p.id === playbookId);
	if (!playbook) {
		throw new BadRequestError(`Unknown playbook: ${playbookId}`);
	}

	const path: string[] = [];
	const byId = new Map(playbook.steps.map((s) => [s.id, s]));
	let current: string | undefined = playbook.steps[0]?.id;
	const visited = new Set<string>();

	while (current && byId.has(current) && !visited.has(current)) {
		visited.add(current);
		const step: PlaybookStep | undefined = byId.get(current);
		if (!step) break;
		const decision = Boolean(answers[step.id]);
		path.push(`${step.id}:${decision ? "yes" : "no"}`);
		current = decision ? step.on_yes : step.on_no;
	}

	return {
		playbook: playbook.id,
		path,
		next_action: current ?? "done",
		requires_approval: playbook.requires_approval,
	};
}

export async function runWithWatchdog(
	cmd: string[],
	timeoutMs: number,
): Promise<{
	ok: boolean;
	timed_out: boolean;
	exit_code: number;
	stdout: string;
	stderr: string;
	duration_ms: number;
}> {
	const start = Date.now();
	const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
	let timedOut = false;

	const timer = setTimeout(() => {
		timedOut = true;
		try {
			proc.kill("SIGKILL");
		} catch {
			// process already exited
		}
	}, Math.max(50, timeoutMs));

	try {
		const [stdout, stderr, exitCode] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		]);
		return {
			ok: !timedOut && exitCode === 0,
			timed_out: timedOut,
			exit_code: timedOut ? -1 : exitCode,
			stdout: stdout.trim(),
			stderr: stderr.trim(),
			duration_ms: Date.now() - start,
		};
	} finally {
		clearTimeout(timer);
	}
}
