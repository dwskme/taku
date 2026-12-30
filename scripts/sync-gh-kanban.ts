#!/usr/bin/env bun
/**
 * Idempotently creates/links the "Taku Roadmap" GitHub Project v2 for dwskme/taku
 * and adds all open issues to it.
 *
 * Prerequisites:
 *   gh auth refresh -s project,read:project
 *   bun scripts/sync-gh-kanban.ts
 */

const OWNER = "dwskme";
const REPO = "dwskme/taku";
const PROJECT_TITLE = "Taku Roadmap";

type CmdResult = {
  code: number;
  stdout: string;
  stderr: string;
};

async function runGh(args: string[]): Promise<CmdResult> {
  const proc = Bun.spawn(["gh", ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout: stdout.trim(), stderr: stderr.trim() };
}

function isMissingProjectScope(stderr: string): boolean {
  return (
    stderr.includes("missing required scopes") ||
    stderr.includes("read:project") ||
    stderr.includes("project") && stderr.includes("gh auth refresh")
  );
}

type ProjectSummary = {
  number: number;
  title: string;
  url: string;
};

async function findOrCreateProject(): Promise<ProjectSummary> {
  const listRes = await runGh(["project", "list", "--owner", OWNER, "--limit", "100", "--format", "json"]);
  if (listRes.code !== 0) {
    if (isMissingProjectScope(listRes.stderr)) {
      console.error("Missing GitHub Projects OAuth scope. Run:");
      console.error("  gh auth refresh -s project,read:project && bun scripts/sync-gh-kanban.ts");
      process.exit(1);
    }
    console.error("Failed to list GitHub projects:", listRes.stderr);
    process.exit(1);
  }

  const parsed = JSON.parse(listRes.stdout || "{}") as { projects?: ProjectSummary[] };
  const existing = (parsed.projects ?? []).find((p) => p.title === PROJECT_TITLE);
  if (existing) {
    console.log(`Found existing project #${existing.number}: ${existing.title} (${existing.url})`);
    return existing;
  }

  const createRes = await runGh([
    "project",
    "create",
    "--owner",
    OWNER,
    "--title",
    PROJECT_TITLE,
    "--format",
    "json",
  ]);
  if (createRes.code !== 0) {
    if (isMissingProjectScope(createRes.stderr)) {
      console.error("Missing GitHub Projects write scope. Run:");
      console.error("  gh auth refresh -s project,read:project && bun scripts/sync-gh-kanban.ts");
      process.exit(1);
    }
    console.error("Failed to create GitHub project:", createRes.stderr);
    process.exit(1);
  }

  const created = JSON.parse(createRes.stdout) as ProjectSummary;
  console.log(`Created project #${created.number}: ${created.title} (${created.url})`);
  return created;
}

async function linkProjectToRepo(projectNumber: number): Promise<void> {
  const linkRes = await runGh([
    "project",
    "link",
    String(projectNumber),
    "--owner",
    OWNER,
    "--repo",
    REPO,
  ]);
  if (linkRes.code !== 0) {
    if (linkRes.stderr.toLowerCase().includes("already linked")) {
      console.log(`Project #${projectNumber} is already linked to ${REPO}.`);
      return;
    }
    console.error(`Warning: failed to link project #${projectNumber} to ${REPO}: ${linkRes.stderr}`);
    return;
  }
  console.log(`Linked project #${projectNumber} to ${REPO}.`);
}

async function getExistingItemUrls(projectNumber: number): Promise<Set<string>> {
  const itemRes = await runGh([
    "project",
    "item-list",
    String(projectNumber),
    "--owner",
    OWNER,
    "--limit",
    "200",
    "--format",
    "json",
  ]);
  if (itemRes.code !== 0) {
    console.error("Failed to list project items:", itemRes.stderr);
    process.exit(1);
  }
  const parsed = JSON.parse(itemRes.stdout || "{}") as {
    items?: Array<{ content?: { url?: string } }>;
  };
  const urls = new Set<string>();
  for (const item of parsed.items ?? []) {
    if (item.content?.url) {
      urls.add(item.content.url);
    }
  }
  return urls;
}

async function main() {
  const project = await findOrCreateProject();
  await linkProjectToRepo(project.number);

  const existingUrls = await getExistingItemUrls(project.number);

  const issuesRes = await runGh([
    "issue",
    "list",
    "-R",
    REPO,
    "--state",
    "open",
    "--limit",
    "100",
    "--json",
    "number,title,url",
  ]);
  if (issuesRes.code !== 0) {
    console.error("Failed to list open issues:", issuesRes.stderr);
    process.exit(1);
  }

  const openIssues = JSON.parse(issuesRes.stdout || "[]") as Array<{
    number: number;
    title: string;
    url: string;
  }>;

  // Add in ascending issue-number order for clean board ordering
  openIssues.sort((a, b) => a.number - b.number);

  let added = 0;
  let skipped = 0;

  for (const issue of openIssues) {
    if (existingUrls.has(issue.url)) {
      skipped++;
      continue;
    }
    const addRes = await runGh([
      "project",
      "item-add",
      String(project.number),
      "--owner",
      OWNER,
      "--url",
      issue.url,
    ]);
    if (addRes.code !== 0) {
      console.error(`Failed to add #${issue.number} (${issue.url}): ${addRes.stderr}`);
      process.exit(1);
    }
    added++;
    console.log(`Added #${issue.number}: ${issue.title}`);
  }

  console.log(
    `\nSynced ${PROJECT_TITLE} (#${project.number}) -> ${REPO}: added=${added}, skipped=${skipped}, total_open=${openIssues.length}`
  );
  if (project.url) {
    console.log(`Board URL: ${project.url}`);
  }
}

main();
