export interface VisualPalette {
  bg: string;
  rule: string;
  ink: string;
  muted: string;
  accent: string;
}

export const DEFAULT_VISUAL_PALETTE: VisualPalette = {
  bg: "#1f222a",
  rule: "#42495c",
  ink: "#eaedf3",
  muted: "#939cae",
  accent: "#6c96f0",
};

export function readDomVisualPalette(): VisualPalette {
  if (typeof document === "undefined" || typeof getComputedStyle === "undefined") {
    return { ...DEFAULT_VISUAL_PALETTE };
  }
  const cs = getComputedStyle(document.documentElement);
  return {
    bg: cs.getPropertyValue("--surface").trim() || DEFAULT_VISUAL_PALETTE.bg,
    rule: cs.getPropertyValue("--rule-strong").trim() || DEFAULT_VISUAL_PALETTE.rule,
    ink: cs.getPropertyValue("--ink").trim() || DEFAULT_VISUAL_PALETTE.ink,
    muted: cs.getPropertyValue("--muted").trim() || DEFAULT_VISUAL_PALETTE.muted,
    accent: cs.getPropertyValue("--accent").trim() || DEFAULT_VISUAL_PALETTE.accent,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function wrapSvgLines(text: string, maxChars: number, maxLines = 10): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const limit = Math.max(1, maxChars);
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= limit) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length > limit ? word.slice(0, limit) : word;
    }
  }
  if (current) lines.push(current);

  if (maxLines > 0 && lines.length > maxLines) {
    const sliced = lines.slice(0, maxLines);
    const last = sliced[maxLines - 1];
    sliced[maxLines - 1] =
      last.length >= limit ? `${last.slice(0, Math.max(1, limit - 3))}...` : `${last}...`;
    return sliced;
  }

  return lines;
}

export function buildSocialCardSvg(opts: {
  kicker: string;
  headline: string;
  sub: string;
  footer: string;
  ratio: "wide" | "square";
  palette?: VisualPalette;
}): string {
  const palette = opts.palette ?? readDomVisualPalette();
  const w = opts.ratio === "wide" ? 1200 : 1080;
  const h = opts.ratio === "wide" ? 630 : 1080;

  const headSize = opts.ratio === "wide" ? 56 : 60;
  const headLineHeight = opts.ratio === "wide" ? 68 : 74;
  const headMaxChars = opts.ratio === "wide" ? 32 : 26;
  const headMaxLines = opts.ratio === "wide" ? 3 : 4;

  const subSize = 26;
  const subLineHeight = 38;
  const subMaxChars = opts.ratio === "wide" ? 62 : 48;
  const subMaxLines = opts.ratio === "wide" ? 3 : 4;

  const headLines = wrapSvgLines(opts.headline, headMaxChars, headMaxLines);
  const subLines = wrapSvgLines(opts.sub, subMaxChars, subMaxLines);

  const headStartY = opts.ratio === "wide" ? 234 : 290;
  const subStartY = headStartY + Math.max(1, headLines.length) * headLineHeight + 24;

  const headTspans = headLines
    .map(
      (line, idx) =>
        `<tspan x="84" dy="${idx === 0 ? 0 : headLineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join("");

  const subTspans = subLines
    .map(
      (line, idx) =>
        `<tspan x="84" dy="${idx === 0 ? 0 : subLineHeight}">${escapeXml(line)}</tspan>`,
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${palette.bg}"/>
  <rect x="36" y="36" width="${w - 72}" height="${h - 72}" rx="12" fill="none" stroke="${palette.rule}" stroke-width="2"/>
  <rect x="84" y="88" width="48" height="4" rx="2" fill="${palette.accent}"/>
  <text x="84" y="136" fill="${palette.muted}" font-family="IBM Plex Mono, monospace" font-size="22">${escapeXml(opts.kicker)}</text>
  <text x="84" y="${headStartY}" fill="${palette.ink}" font-family="Newsreader, Georgia, serif" font-size="${headSize}" font-weight="500">${headTspans}</text>
  <text x="84" y="${subStartY}" fill="${palette.muted}" font-family="Geist, sans-serif" font-size="${subSize}">${subTspans}</text>
  <text x="84" y="${h - 76}" fill="${palette.muted}" font-family="IBM Plex Mono, monospace" font-size="20">${escapeXml(opts.footer)}</text>
</svg>`;
}

export function svgToPngDataUrl(svgMarkup: string, width: number, height: number): Promise<string> {
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return Promise.reject(new Error("Canvas PNG export requires a browser environment"));
  }
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error("Could not create 2D canvas context"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const pngUrl = canvas.toDataURL("image/png");
        URL.revokeObjectURL(url);
        resolve(pngUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err instanceof Error ? err : new Error("PNG export failed"));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to decode SVG for PNG export"));
    };
    img.src = url;
  });
}
