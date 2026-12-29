import fs from "node:fs";
import path from "node:path";

const [kindRaw = "project", slugRaw = "", ...titleParts] = process.argv.slice(2);
const kind = kindRaw === "article" ? "article" : "project";
const slug = slugRaw
	.toLowerCase()
	.trim()
	.replace(/[^a-z0-9-]+/g, "-")
	.replace(/^-+|-+$/g, "");
const title = titleParts.join(" ").trim() || slug || "Untitled Draft";
const today = new Date().toISOString().slice(0, 10);

if (!slug) {
	console.error('Usage: bun run new -- <project|article> <slug> "Title"');
	process.exit(1);
}

const outDir = path.resolve(process.cwd(), "drafts", kind === "project" ? "projects" : "articles");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `${slug}.mdx`);
if (fs.existsSync(outFile)) {
	console.error(`Draft already exists: ${outFile}`);
	process.exit(1);
}

const template =
	kind === "project"
		? `---
title: "${title}"
shortTitle: "${title.slice(0, 48)}"
subtitle: "Concise 4-6 word subtitle"
description: "One-sentence technical summary of what this builds and why."
publishDate: "${today}"
tier: "case-study"
domains: ["Software Engineering"]
tech: ["TypeScript"]
highlights:
  - "First key engineering outcome"
  - "Second key engineering outcome"
marginNote: "Short handwritten margin insight."
stickyReminder: "Practical deployment or validation note."
status: "lab"
featured: false
order: 99
---

> **Core problem:** Explain the bottleneck and architectural fix in 1-2 sentences.

## System Architecture

Describe the data flow and boundaries.

## Engineering Decisions

| Area | Choice | Why it mattered |
| :--- | :--- | :--- |
| **Core** | Choice | Concrete engineering tradeoff |

## Challenges & Validation

- **Challenge:** How it was tested and verified.

## Known Limits & Next

- **Current scope:** Honest note on what comes next.
`
		: `---
title: "${title}"
description: "One-sentence article summary."
publishDate: "${today}"
category: "engineering"
tags: ["notes"]
pinned: false
draft: false
---

Write your post here.
`;

fs.writeFileSync(outFile, template, "utf8");
console.log(`Created draft: ${outFile}`);
