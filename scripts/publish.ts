import fs from "node:fs";
import path from "node:path";

const SITE_ROOT = process.env.TAKU_SITE_ROOT?.trim() || "";
const draftArg = process.argv[2];

if (!draftArg) {
	console.error("Usage: TAKU_SITE_ROOT=/path/to/site bun run publish -- <draft-file.mdx>");
	process.exit(1);
}
if (!SITE_ROOT) {
	console.error("Missing TAKU_SITE_ROOT env var (target static site directory).");
	process.exit(1);
}

const absDraft = path.resolve(process.cwd(), draftArg);
if (!fs.existsSync(absDraft)) {
	console.error(`Draft not found: ${absDraft}`);
	process.exit(1);
}

const raw = fs.readFileSync(absDraft, "utf8");
const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
if (!fmMatch) {
	console.error("Missing YAML frontmatter block (--- ... ---)");
	process.exit(1);
}

const fm = fmMatch[1];
for (const req of ["title", "description", "publishDate"]) {
	if (!new RegExp(`^${req}:\\s*.+$`, "m").test(fm)) {
		console.error(`Missing required frontmatter field: ${req}`);
		process.exit(1);
	}
}

const dateMatch = fm.match(/^publishDate:\s*["']?([^"'\r\n]+)["']?\s*$/m);
if (!dateMatch || Number.isNaN(new Date(dateMatch[1].trim()).getTime())) {
	console.error("Invalid publishDate (expected YYYY-MM-DD)");
	process.exit(1);
}

const isArticle = absDraft.includes(`${path.sep}articles${path.sep}`);
const destDir = path.join(SITE_ROOT, "src/content", isArticle ? "articles" : "projects");
fs.mkdirSync(destDir, { recursive: true });

const destFile = path.join(destDir, path.basename(absDraft));
fs.writeFileSync(destFile, raw, "utf8");
console.log(`Published to ${destFile}`);
