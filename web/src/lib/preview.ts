// Pure TypeScript mirror of the shared `taku-wasm` contract.
// Keep identical signatures when swapping in compiled Blood or Rust WASM.

export interface ParsedDocument {
  frontmatter: Record<string, string | string[]>;
  body: string;
  errors: string[];
}

export interface LinkedInLint {
  chars: number;
  foldIndex: number;
  overFold: boolean;
  warnings: string[];
}

const LINKEDIN_FOLD = 210;
const LINKEDIN_MAX = 3000;
const X_MAX = 280;

export function parseFrontmatter(raw: string): ParsedDocument {
  const errors: string[] = [];
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, body: raw, errors: ["Missing YAML frontmatter block"] };
  }

  const frontmatter: Record<string, string | string[]> = {};
  const lines = match[1].split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const sep = trimmed.indexOf(":");
    if (sep === -1) {
      errors.push(`Invalid frontmatter line: ${trimmed}`);
      continue;
    }
    const key = trimmed.slice(0, sep).trim();
    const rawVal = trimmed.slice(sep + 1).trim();

    if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
      const inner = rawVal.slice(1, -1).trim();
      frontmatter[key] = inner
        ? inner.split(",").map((item) => item.trim().replace(/^["']|["']$/g, ""))
        : [];
    } else {
      frontmatter[key] = rawVal.replace(/^["']|["']$/g, "");
    }
  }

  return { frontmatter, body: match[2], errors };
}

export function lintLinkedIn(text: string): LinkedInLint {
  const clean = text.trim();
  const warnings: string[] = [];

  if (clean.length > LINKEDIN_MAX) {
    warnings.push(`Exceeds LinkedIn ${LINKEDIN_MAX}-character limit (${clean.length})`);
  }
  if (/excited to announce|thrilled to share|game-changing|revolutionary/i.test(clean)) {
    warnings.push("Possible hype filler phrase detected (taku-linkedin-hype)");
  }

  const firstBreak = clean.indexOf("\n\n");
  const foldIndex =
    firstBreak !== -1 && firstBreak < LINKEDIN_FOLD
      ? firstBreak
      : Math.min(clean.length, LINKEDIN_FOLD);

  return {
    chars: clean.length,
    foldIndex,
    overFold: clean.length > LINKEDIN_FOLD,
    warnings,
  };
}

export function splitXThread(text: string): string[] {
  const paragraphs = text
    .trim()
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const posts: string[] = [];
  for (const para of paragraphs) {
    if (para.length <= X_MAX) {
      posts.push(para);
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length <= X_MAX) {
        current = candidate;
      } else {
        if (current) posts.push(current);
        current = word.length > X_MAX ? word.slice(0, X_MAX) : word;
      }
    }
    if (current) posts.push(current);
  }
  return posts;
}

export function cleanReadme(raw: string, repoUrl = ""): string {
  if (!raw) return "";
  const baseRepo = repoUrl
    ? repoUrl
        .trim()
        .replace(/\/+$/, "")
        .replace(/\.git$/i, "")
    : "";
  const stripRelPrefix = (rel: string) => rel.trim().replace(/^\.\//, "").replace(/^\/+/, "");

  return raw
    .replace(/<img\s+[^>]*src=["'](?!https?:\/\/|data:)[^"']*["'][^>]*\/?>/gi, "")
    .replace(/<p[^>]*align=["']center["'][^>]*>\s*<\/p>/gi, "")
    .replace(/^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/gim, "> **$1:**")
    .replace(
      /<a\b[^>]*\bhref=(["'])(?!https?:\/\/|#|mailto:|tel:|\/\/)([^"']+)\1[^>]*>([\s\S]*?)<\/a>/gi,
      (_m, _q: string, rel: string, inner: string) => {
        const text = inner.replace(/<[^>]+>/g, "").trim();
        if (!text) return "";
        const cleanRel = stripRelPrefix(rel);
        return baseRepo ? `[${text}](${baseRepo}/blob/HEAD/${cleanRel})` : text;
      },
    )
    .replace(
      /(?<!!)\[((?:[^[\]]|\[[^\]]*\])+)\]\((?!https?:\/\/|#|mailto:|tel:|\/\/)([^)]+)\)/g,
      (_m, label: string, rel: string) => {
        const cleanRel = stripRelPrefix(rel);
        return baseRepo ? `[${label}](${baseRepo}/blob/HEAD/${cleanRel})` : label;
      },
    )
    .trim();
}
