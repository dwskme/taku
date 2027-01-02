export interface CriticAxis {
  name: "Hook" | "Clarity" | "Specificity" | "Trust" | "Fit";
  score: number;
  note: string;
}

export interface PersonaCritique {
  persona: "Senior Eng" | "HN Cynic" | "ADHD Skimmer";
  score: number;
  verdict: string;
  issue: string;
}

export interface DraftScorecard {
  total: number;
  axes: CriticAxis[];
  personas: PersonaCritique[];
  findings: string[];
}

export interface HookVariation {
  id: string;
  label: string;
  hook: string;
  rationale: string;
}

const HYPE_WORDS =
  /\b(game-?changer|revolutionary|unleash|delve|synergy|mind-?blowing|10x|disruptive|insane|epic)\b/gi;
const NUMBER_PATTERN = /\b\d+(?:\.\d+)?(?:%|ms|s|x|k|m|gb|mb|kb|px)?\b/g;

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function firstLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean) ?? ""
  );
}

export function scoreDraft(body: string, platform: string): DraftScorecard {
  const clean = body.trim();
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const words = clean ? clean.split(/\s+/).filter(Boolean) : [];
  const lead = firstLine(clean);
  const hypeMatches = clean.match(HYPE_WORDS) ?? [];
  const numMatches = clean.match(NUMBER_PATTERN) ?? [];
  const hasLimit = /\b(limit|trade-?off|caveat|breaks|downside|doesn't|does not|still)\b/i.test(
    clean,
  );
  const paragraphs = clean
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const longestParagraphWords = paragraphs.reduce(
    (max, p) => Math.max(max, p.split(/\s+/).filter(Boolean).length),
    0,
  );

  let hookScore = 62;
  if (lead.length >= 24 && lead.length <= 140) hookScore += 20;
  else if (lead.length > 180) hookScore -= 18;
  if (/\d/.test(lead)) hookScore += 10;
  if (/^(today i|i am excited|thrilled to|quick update)/i.test(lead)) hookScore -= 18;
  hookScore = clampScore(hookScore);

  let clarityScore = 84;
  if (longestParagraphWords > 65) clarityScore -= 22;
  else if (longestParagraphWords > 45) clarityScore -= 10;
  if (lines.length >= 3) clarityScore += 6;
  if (words.length < 15) clarityScore -= 20;
  clarityScore = clampScore(clarityScore);

  let specificityScore = 50 + Math.min(35, numMatches.length * 10);
  if (/`[^`]+`/.test(clean)) specificityScore += 10;
  if (words.length >= 40) specificityScore += 5;
  specificityScore = clampScore(specificityScore);

  let trustScore = 76 + (hasLimit ? 18 : -10) - hypeMatches.length * 12;
  trustScore = clampScore(trustScore);

  let fitScore = 78;
  const plat = platform.toLowerCase();
  if (plat === "linkedin") {
    if (lead.length <= 210) fitScore += 12;
    else fitScore -= 20;
    if (words.length > 420) fitScore -= 10;
  } else if (plat === "x") {
    if (clean.length <= 280 || clean.includes("\n\n")) fitScore += 12;
    else fitScore -= 15;
  } else if (plat === "reddit") {
    if (hasLimit) fitScore += 12;
    if (hypeMatches.length > 0) fitScore -= 15;
  } else if (plat === "blog") {
    if (words.length >= 120) fitScore += 12;
    else fitScore -= 10;
  }
  fitScore = clampScore(fitScore);

  const axes: CriticAxis[] = [
    {
      name: "Hook",
      score: hookScore,
      note:
        lead.length === 0
          ? "Add a concrete opening line."
          : lead.length > 180
            ? "Opening line runs past the scannable fold."
            : "Opening line lands cleanly.",
    },
    {
      name: "Clarity",
      score: clarityScore,
      note:
        longestParagraphWords > 50
          ? "Break up dense paragraphs into 1-2 sentences."
          : "Paragraph pacing stays readable.",
    },
    {
      name: "Specificity",
      score: specificityScore,
      note:
        numMatches.length === 0
          ? "Add a concrete number, latency, size, or file path."
          : `Found ${numMatches.length} concrete number(s).`,
    },
    {
      name: "Trust",
      score: trustScore,
      note:
        hypeMatches.length > 0
          ? `Cut hype terms: ${[...new Set(hypeMatches.map((m) => m.toLowerCase()))].join(", ")}.`
          : hasLimit
            ? "Includes an honest trade-off or limit."
            : "Add one honest limit to boost credibility.",
    },
    {
      name: "Fit",
      score: fitScore,
      note: `Tuned for ${plat || "linkedin"}.`,
    },
  ];

  const total = clampScore(axes.reduce((sum, a) => sum + a.score, 0) / axes.length);

  const findings: string[] = [];
  if (hypeMatches.length > 0) {
    findings.push(
      `Remove hype wording: ${[...new Set(hypeMatches.map((m) => m.toLowerCase()))].join(", ")}.`,
    );
  }
  if (!hasLimit) findings.push("Name one honest trade-off or failure mode.");
  if (numMatches.length === 0) findings.push("Anchor the claim with at least one concrete metric.");
  if (longestParagraphWords > 55) {
    findings.push("Split the longest paragraph for faster scanning.");
  }
  if (plat === "linkedin" && lead.length > 210) {
    findings.push("Trim the opening line under 210 chars before the fold.");
  }

  return {
    total,
    axes,
    personas: runPersonaCritiques(axes, hypeMatches.length, hasLimit, longestParagraphWords),
    findings,
  };
}

export function runPersonaCritiques(
  axes: CriticAxis[],
  hypeCount: number,
  hasLimit: boolean,
  longestParagraphWords: number,
): PersonaCritique[] {
  const byName = new Map(axes.map((a) => [a.name, a.score]));
  const hook = byName.get("Hook") ?? 60;
  const spec = byName.get("Specificity") ?? 60;
  const trust = byName.get("Trust") ?? 60;
  const clarity = byName.get("Clarity") ?? 60;

  return [
    {
      persona: "Senior Eng",
      score: clampScore(spec * 0.55 + trust * 0.45),
      verdict: spec >= 75 && trust >= 75 ? "Credible ship note" : "Needs harder proof",
      issue:
        spec < 70
          ? "Show the constraint, file path, or measured delta."
          : "Solid concrete detail for peers.",
    },
    {
      persona: "HN Cynic",
      score: clampScore(trust * 0.65 + spec * 0.35 - hypeCount * 8),
      verdict:
        hypeCount > 0 ? "Smells like marketing" : hasLimit ? "Fair framing" : "Where's the catch?",
      issue:
        hypeCount > 0
          ? "Strip adjectives and marketing verbs immediately."
          : hasLimit
            ? "Honest limit disarms skepticism."
            : "Add where this approach breaks down.",
    },
    {
      persona: "ADHD Skimmer",
      score: clampScore(hook * 0.55 + clarity * 0.45),
      verdict: hook >= 75 && longestParagraphWords <= 45 ? "Easy to scan" : "Too dense up front",
      issue:
        longestParagraphWords > 45
          ? "Cut blocks over 45 words into short bullets."
          : "Spacing and hook hold attention.",
    },
  ];
}

export function generateHookVariations(title: string, body: string): HookVariation[] {
  const subject = title.trim() || firstLine(body) || "this local workflow";
  const shortSubject = subject.length > 72 ? `${subject.slice(0, 69).trim()}...` : subject;

  return [
    {
      id: "direct",
      label: "Direct proof",
      hook: `Shipped ${shortSubject} without adding another SaaS dependency.`,
      rationale: "Leads with the outcome and constraint in one tight line.",
    },
    {
      id: "friction",
      label: "Friction first",
      hook: `I got tired of doing ${shortSubject} by hand, so I replaced it with one local script.`,
      rationale: "Opens on relatable developer pain before the solution.",
    },
    {
      id: "limit",
      label: "Honest limit",
      hook: `${shortSubject} is not for every team — here is why it works solo and where it breaks.`,
      rationale: "Disarms skeptical readers by naming the boundary upfront.",
    },
  ];
}
