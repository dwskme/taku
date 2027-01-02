<script lang="ts">
  import SvelteMarkdown from "@humanspeak/svelte-markdown";
  import { Dialog, Tabs } from "bits-ui";
  import {
    BarChart3,
    Code2,
    Download,
    Eraser,
    ExternalLink,
    GitFork,
    LayoutTemplate,
    Loader2,
    PenTool,
    Plus,
    Save,
    Shapes,
    Sparkles,
    Trash2,
    X,
  } from "lucide-svelte";
  import { Pane, PaneGroup, PaneResizer } from "paneforge";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import Textarea from "../components/ui/Textarea.svelte";
  import {
    type DecisionRecord,
    type MediaAsset,
    type ToolStatus,
    type VisualPresetSummary,
    type VisualRenderResult,
    type VisualTool,
    createDecision,
    deleteDecision,
    deleteMediaFile,
    fetchDecisions,
    fetchMedia,
    fetchToolsStatus,
    fetchVisualPresets,
    mediaFileUrl,
    mediaFileUrlFromPath,
    renderVisual,
    renderVisualPreset,
    slugifyTitle,
  } from "../lib/api";
  import { cn } from "../lib/cn";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";
  import { buildSocialCardSvg as createSocialCardSvg, svgToPngDataUrl } from "../lib/visual-svg";

  const VISUAL_TOOLS: readonly VisualTool[] = ["d2", "typst", "freeze", "takumi"];
  const CORE_CLIS = ["takumi", "typst", "d2", "freeze", "qmd"];

  const STARTER_D2 = `vault: ~/StudioVault (Markdown + YAML)
engine: Taku Bun API (127.0.0.1:4177)
ui: Svelte 5 Atelier

ui -> engine: HTTP /api
engine -> vault: Read / Write + FTS5`;

  function isImage(filename: string): boolean {
    return /\.(svg|png|jpe?g|webp|gif)$/i.test(filename);
  }

  function escapeXml(value: string): string {
    return value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let labMode = $state<"card" | "code" | "chart" | "canvas" | "sketch" | "diagram" | "decisions">("card");
  let savingVault = $state(false);
  let zoomAsset = $state<MediaAsset | null>(null);
  let zoomScale = $state<1 | 1.5>(1);
  let visualPresets = $state<VisualPresetSummary[]>([]);
  let presetOutput = $state<{ filename: string; tool: string; source: string } | null>(null);

  $effect(() => {
    void fetchVisualPresets().then((res) => {
      if (res.ok) visualPresets = res.data;
    });
  });

  async function applyVisualPreset(preset: VisualPresetSummary) {
    if (preset.id === "og-1200x630") {
      labMode = "card";
      cardRatio = "wide";
      cardKicker = defaultKicker();
      cardHeadline = defaultHeadline();
      cardSub = "Local-first engineering note";
      cardFooter = defaultFooter();
      presetOutput = null;
      toast.success("Loaded 1200×630 Social Card studio");
      return;
    }
    const res = await renderVisualPreset({
      preset_id: preset.id,
      title: app.activeProject ? `${app.activeProject} overview` : "Taku Studio",
      subtitle: "Local-first engineering note",
      theme: app.isDark ? "ink" : "paper",
    });
    if (res.ok) {
      presetOutput = { filename: res.data.filename, tool: res.data.tool, source: res.data.source };
      try {
        await navigator.clipboard.writeText(res.data.source);
        toast.success(`Generated ${res.data.filename} & copied source`);
      } catch {
        toast.success(`Generated ${res.data.filename}`);
      }
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  // 5. Interactive Node Canvas state
  interface CanvasNode {
    id: string;
    label: string;
    x: number;
    y: number;
  }
  let canvasNodes = $state<CanvasNode[]>([
    { id: "n1", label: "StudioVault", x: 90, y: 120 },
    { id: "n2", label: "Taku Server", x: 290, y: 120 },
    { id: "n3", label: "Svelte 5 UI", x: 490, y: 120 },
  ]);
  let canvasEdges = $state<Array<{ from: string; to: string }>>([
    { from: "n1", to: "n2" },
    { from: "n2", to: "n3" },
  ]);
  let draggingNodeId = $state<string | null>(null);
  let newNodeLabel = $state("");

  function addCanvasNode() {
    const label = newNodeLabel.trim() || `Node ${canvasNodes.length + 1}`;
    const id = `n-${Date.now()}`;
    const prev = canvasNodes[canvasNodes.length - 1];
    canvasNodes = [
      ...canvasNodes,
      { id, label, x: 120 + (canvasNodes.length % 4) * 120, y: 220 },
    ];
    if (prev) canvasEdges = [...canvasEdges, { from: prev.id, to: id }];
    newNodeLabel = "";
  }

  function buildNodeCanvasSvg(): string {
    const cs = getComputedStyle(document.documentElement);
    const bg = cs.getPropertyValue("--bg").trim() || "#17191f";
    const surface = cs.getPropertyValue("--surface").trim() || "#1f222a";
    const rule = cs.getPropertyValue("--rule-strong").trim() || "#42495c";
    const ink = cs.getPropertyValue("--ink").trim() || "#eaedf3";
    const accent = cs.getPropertyValue("--accent").trim() || "#6c96f0";
    const byId = new Map(canvasNodes.map((n) => [n.id, n]));
    const lines = canvasEdges
      .map((e) => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        return a && b
          ? `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${accent}" stroke-width="2"/>`
          : "";
      })
      .join("\n  ");
    const rects = canvasNodes
      .map(
        (n) => `<rect x="${n.x - 64}" y="${n.y - 24}" width="128" height="48" rx="8" fill="${surface}" stroke="${rule}" stroke-width="1.5"/>
  <text x="${n.x}" y="${n.y + 4}" text-anchor="middle" fill="${ink}" font-family="IBM Plex Mono, monospace" font-size="12">${escapeXml(n.label)}</text>`,
      )
      .join("\n  ");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="340" viewBox="0 0 680 340">
  <rect width="680" height="340" fill="${bg}"/>
  ${lines}
  ${rects}
</svg>`;
  }

  // 6. Sketch Whiteboard state
  let sketchCanvas: HTMLCanvasElement | undefined = $state();
  let sketchTool = $state<"pen" | "eraser">("pen");
  let drawing = false;

  function sketchPos(e: PointerEvent): { x: number; y: number } {
    if (!sketchCanvas) return { x: 0, y: 0 };
    const rect = sketchCanvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * sketchCanvas.width,
      y: ((e.clientY - rect.top) / rect.height) * sketchCanvas.height,
    };
  }

  function startSketch(e: PointerEvent) {
    if (!sketchCanvas) return;
    const ctx = sketchCanvas.getContext("2d");
    if (!ctx) return;
    drawing = true;
    const { x, y } = sketchPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function moveSketch(e: PointerEvent) {
    if (!drawing || !sketchCanvas) return;
    const ctx = sketchCanvas.getContext("2d");
    if (!ctx) return;
    const cs = getComputedStyle(document.documentElement);
    const { x, y } = sketchPos(e);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = sketchTool === "eraser" ? 18 : 2.5;
    ctx.strokeStyle =
      sketchTool === "eraser"
        ? cs.getPropertyValue("--surface").trim() || "#1f222a"
        : cs.getPropertyValue("--accent").trim() || "#6c96f0";
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function endSketch() {
    drawing = false;
  }

  function clearSketch() {
    if (!sketchCanvas) return;
    const ctx = sketchCanvas.getContext("2d");
    ctx?.clearRect(0, 0, sketchCanvas.width, sketchCanvas.height);
  }

  async function saveToVaultMedia(assetName: string, svgOrDataUrl: string, kind: "svg" | "canvas" = "svg") {
    if (savingVault) return;
    savingVault = true;
    const res = await renderVisual({
      tool: kind,
      project: slugifyTitle(project || "taku"),
      name: slugifyTitle(assetName),
      source: svgOrDataUrl,
    });
    savingVault = false;
    if (res.ok) {
      toast.success(`Saved to ${res.data.output_path || res.data.source_path}`);
      await loadVisual();
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Save failed (${res.status})`);
    }
  }

  function defaultKicker(): string {
    if (app.activeProject) return app.activeProject;
    const domain = app.profile.blog_domain?.trim();
    if (domain && domain !== "example.dev") return domain;
    return app.profile.handle?.trim() || "studio.local";
  }

  function defaultHeadline(): string {
    const proj = app.availableProjects.find((p) => p.slug === app.activeProject);
    if (proj?.title) return `${proj.title} — build notes.`;
    if (app.activeProject) return `${app.activeProject} — build notes.`;
    return "Local-first personal studio with zero lock-in.";
  }

  function defaultFooter(): string {
    const who = app.profile.name?.trim() || "Studio Author";
    return app.activeProject ? `${app.activeProject} / ${who}` : who;
  }

  function defaultCodeFilename(): string {
    const slug = app.activeProject ? slugifyTitle(app.activeProject) : "studio";
    return `src/${slug}.ts`;
  }

  function defaultCodeBody(): string {
    const slug = app.activeProject ? slugifyTitle(app.activeProject) : "studio";
    return `export async function summarize(slug = "${slug}") {\n  const note = await readVaultProject(slug);\n  return { slug, status: note.status, updated: note.updated };\n}`;
  }

  // 1. Editorial / Social Card Studio state
  let cardEdited = $state(false);
  let cardKicker = $state(defaultKicker());
  let cardHeadline = $state(defaultHeadline());
  let cardSub = $state("Plain Markdown vault, SQLite FTS5 index, and deterministic MCP tools.");
  let cardFooter = $state(defaultFooter());
  let cardRatio = $state<"wide" | "square">("wide");
  let exportingPng = $state(false);
  let confirmDeleteDecisionSlug = $state<string | null>(null);
  let confirmDeleteVisualPath = $state<string | null>(null);

  async function confirmRemoveDecision(slug: string) {
    const res = await deleteDecision(slug);
    confirmDeleteDecisionSlug = null;
    if (res.ok) {
      decisions = decisions.filter((d) => d.slug !== slug);
      toast.success(`Deleted ADR ${slug}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Delete failed (${res.status})`);
    }
  }

  async function confirmRemoveVisual(asset: MediaAsset) {
    const res = await deleteMediaFile(asset.project, asset.filename);
    confirmDeleteVisualPath = null;
    if (res.ok) {
      assets = assets.filter((a) => a.path !== asset.path);
      if (previewLabel === `${asset.project}/${asset.filename}`) {
        previewSrc = "";
        previewLabel = "";
      }
      toast.success(`Deleted ${asset.project}/${asset.filename}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Delete failed (${res.status})`);
    }
  }

  // 2. Code Art Card state
  let codeEdited = $state(false);
  let codeFilename = $state(defaultCodeFilename());
  let codeLang = $state("TypeScript");
  let codeBody = $state(defaultCodeBody());

  // 3. Data Chart Builder state
  let chartTitle = $state("Weekly Shipping Cadence");
  let chartType = $state<"bar" | "line">("bar");
  let chartCsv = $state("Mon, 4\nTue, 7\nWed, 5\nThu, 9\nFri, 6\nSat, 3");

  const parsedChart = $derived.by(() => {
    const rawRows = chartCsv
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [label, rawVal] = line.split(/[,\t]/).map((s) => s.trim());
        const value = Number(rawVal);
        return { label: label || "Item", value: Number.isFinite(value) ? Math.max(0, value) : 0 };
      });
    const maxVal = Math.max(1, ...rawRows.map((r) => r.value));
    const step = 552 / Math.max(1, rawRows.length);
    const barW = Math.max(18, step * 0.56);
    const rows = rawRows.map((r, i) => {
      const barH = (r.value / maxVal) * 150;
      const x = 24 + i * step + (step - barW) / 2;
      const cx = 24 + i * step + step / 2;
      const y = 184 - barH;
      return { ...r, x, cx, y, barW, barH };
    });
    const polylinePoints = rows.map((r) => `${r.cx},${r.y}`).join(" ");
    return { rows, maxVal, polylinePoints };
  });

  // 4. Native Diagrams state
  let tools = $state<ToolStatus[]>([]);
  let toolsOffline = $state(false);
  let tool = $state<VisualTool>("d2");
  let project = $state(app.activeProject || "taku");
  let name = $state("architecture");

  $effect(() => {
    void app.profile;
    void app.availableProjects;
    if (app.activeProject) {
      project = app.activeProject;
      decProject = app.activeProject;
    }
    if (!cardEdited) {
      cardKicker = defaultKicker();
      cardHeadline = defaultHeadline();
      cardFooter = defaultFooter();
    }
    if (!codeEdited) {
      codeFilename = defaultCodeFilename();
      codeBody = defaultCodeBody();
    }
  });
  let source = $state(STARTER_D2);
  let rendering = $state(false);
  let renderResult = $state<VisualRenderResult | null>(null);
  let previewSrc = $state<string | null>(null);
  let previewLabel = $state("");

  let assets = $state<MediaAsset[]>([]);
  let decisions = $state<DecisionRecord[]>([]);
  let decisionDrawerOpen = $state(false);
  let decTitle = $state("");
  let decProject = $state("taku");
  let decChosen = $state("");
  let decBody = $state("");
  let savingDec = $state(false);

  async function loadVisual() {
    const [toolsRes, decRes, mediaRes] = await Promise.all([
      fetchToolsStatus(),
      fetchDecisions(),
      fetchMedia(),
    ]);
    if (toolsRes.ok) {
      tools = toolsRes.data;
      toolsOffline = false;
    } else if (toolsRes.offline) {
      toolsOffline = true;
    }
    if (decRes.ok) decisions = decRes.data;
    if (mediaRes.ok) {
      assets = mediaRes.data;
      if (!previewSrc) {
        const firstImg = mediaRes.data.find((a) => isImage(a.filename));
        if (firstImg) {
          previewSrc = mediaFileUrl(firstImg.project, firstImg.filename);
          previewLabel = `${firstImg.project}/${firstImg.filename}`;
        }
      }
    }
  }

  $effect(() => {
    void loadVisual();
  });

  const visibleTools = $derived.by(() => {
    if (tools.length > 0) {
      return tools.filter((t) => CORE_CLIS.includes(t.name.toLowerCase()));
    }
    return CORE_CLIS.map((n) => ({ name: n, category: "cli", installed: false, path: "" }));
  });

  const imageAssets = $derived(assets.filter((a) => isImage(a.filename)));

  const inlineSvg = $derived.by(() => {
    const trimmed = source.trim();
    return trimmed.startsWith("<svg") && trimmed.endsWith("</svg>") ? trimmed : null;
  });

  function downloadSvg(svgMarkup: string, filename: string) {
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filename}`);
  }

  function buildSocialCardSvg(): string {
    return createSocialCardSvg({
      kicker: cardKicker,
      headline: cardHeadline,
      sub: cardSub,
      footer: cardFooter,
      ratio: cardRatio,
    });
  }

  function exportSocialCardSvg() {
    downloadSvg(buildSocialCardSvg(), `${slugifyTitle(cardHeadline)}.svg`);
  }

  async function exportSocialCardPng() {
    if (exportingPng) return;
    exportingPng = true;
    try {
      const width = cardRatio === "wide" ? 1200 : 1080;
      const height = cardRatio === "wide" ? 630 : 1080;
      const dataUrl = await svgToPngDataUrl(buildSocialCardSvg(), width, height);
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${slugifyTitle(cardHeadline)}.png`;
      a.click();
      toast.success(`Exported ${slugifyTitle(cardHeadline)}.png (${width}×${height})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "PNG export failed");
    } finally {
      exportingPng = false;
    }
  }

  function buildCodeCardSvg(): string {
    const cs = getComputedStyle(document.documentElement);
    const bg = cs.getPropertyValue("--bg").trim() || "#17191f";
    const surface = cs.getPropertyValue("--surface").trim() || "#1f222a";
    const rule = cs.getPropertyValue("--rule-strong").trim() || "#42495c";
    const ink = cs.getPropertyValue("--ink").trim() || "#eaedf3";
    const accent = cs.getPropertyValue("--accent").trim() || "#6c96f0";
    const lines = codeBody.split(/\r?\n/);
    const height = Math.max(320, 140 + lines.length * 28);
    const textLines = lines
      .map(
        (line, i) =>
          `<text x="68" y="${124 + i * 28}" fill="${ink}" font-family="IBM Plex Mono, monospace" font-size="16" xml:space="preserve">${escapeXml(line || " ")}</text>`,
      )
      .join("\n  ");

    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="${height}" viewBox="0 0 960 ${height}">
  <rect width="960" height="${height}" fill="${bg}"/>
  <rect x="36" y="32" width="888" height="${height - 64}" rx="10" fill="${surface}" stroke="${rule}" stroke-width="1.5"/>
  <rect x="36" y="32" width="888" height="44" rx="10" fill="${surface}"/>
  <line x1="36" y1="76" x2="924" y2="76" stroke="${rule}" stroke-width="1"/>
  <text x="64" y="59" fill="${ink}" font-family="IBM Plex Mono, monospace" font-size="14">${escapeXml(codeFilename)}</text>
  <text x="896" y="59" text-anchor="end" fill="${accent}" font-family="IBM Plex Mono, monospace" font-size="13">${escapeXml(codeLang)}</text>
  ${textLines}
</svg>`;
  }

  function exportCodeCardSvg() {
    downloadSvg(buildCodeCardSvg(), `${slugifyTitle(codeFilename)}.svg`);
  }

  function buildChartSvg(): string {
    const cs = getComputedStyle(document.documentElement);
    const surface = cs.getPropertyValue("--surface").trim() || "#1f222a";
    const rule = cs.getPropertyValue("--rule").trim() || "#2f3442";
    const ink = cs.getPropertyValue("--ink").trim() || "#eaedf3";
    const muted = cs.getPropertyValue("--muted").trim() || "#939cae";
    const accent = cs.getPropertyValue("--accent").trim() || "#6c96f0";
    const rows = parsedChart.rows;
    const maxVal = parsedChart.maxVal;
    const w = 720;
    const h = 360;
    const padL = 52;
    const padR = 32;
    const padT = 68;
    const padB = 56;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const step = rows.length > 0 ? plotW / rows.length : plotW;

    let series = "";
    if (chartType === "bar") {
      series = rows
        .map((r, i) => {
          const barW = Math.max(16, step * 0.56);
          const barH = (r.value / maxVal) * plotH;
          const x = padL + i * step + (step - barW) / 2;
          const y = padT + plotH - barH;
          return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="4" fill="${accent}"/>
  <text x="${(x + barW / 2).toFixed(1)}" y="${h - 24}" text-anchor="middle" fill="${muted}" font-family="IBM Plex Mono, monospace" font-size="12">${escapeXml(r.label)}</text>`;
        })
        .join("\n  ");
    } else {
      const pts = rows
        .map((r, i) => {
          const x = padL + i * step + step / 2;
          const y = padT + plotH - (r.value / maxVal) * plotH;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
      const labels = rows
        .map((r, i) => {
          const x = padL + i * step + step / 2;
          const y = padT + plotH - (r.value / maxVal) * plotH;
          return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${accent}"/>
  <text x="${x.toFixed(1)}" y="${h - 24}" text-anchor="middle" fill="${muted}" font-family="IBM Plex Mono, monospace" font-size="12">${escapeXml(r.label)}</text>`;
        })
        .join("\n  ");
      series = `<polyline fill="none" stroke="${accent}" stroke-width="2.5" points="${pts}"/>\n  ${labels}`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" rx="10" fill="${surface}" stroke="${rule}" stroke-width="1.5"/>
  <text x="${padL}" y="38" fill="${ink}" font-family="Newsreader, Georgia, serif" font-size="22" font-weight="500">${escapeXml(chartTitle)}</text>
  <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="${rule}" stroke-width="1"/>
  ${series}
</svg>`;
  }

  function exportChartSvg() {
    downloadSvg(buildChartSvg(), `${slugifyTitle(chartTitle)}.svg`);
  }

  async function handleRender(e: SubmitEvent) {
    e.preventDefault();
    if (rendering) return;
    rendering = true;
    const res = await renderVisual({
      tool,
      project: slugifyTitle(project),
      name: slugifyTitle(name),
      source,
      theme: app.isDark ? "ink" : "paper",
    });
    rendering = false;

    if (res.ok) {
      renderResult = res.data;
      toast.success(res.data.note || `Visual ${res.data.status}`);
      if (res.data.output_path) {
        const url = mediaFileUrlFromPath(res.data.output_path);
        if (url && isImage(res.data.output_path)) {
          previewSrc = `${url}?t=${Date.now()}`;
          previewLabel = res.data.output_path;
        }
      }
      await loadVisual();
      return;
    }
    renderResult = null;
    if (res.offline) {
      toast.info("Backend offline. Start taku-backend to render visuals.");
      return;
    }
    toast.error(`Render failed (${res.status})`);
  }

  async function handleCreateDecision(e: SubmitEvent) {
    e.preventDefault();
    if (savingDec || !decTitle.trim()) return;
    savingDec = true;
    const res = await createDecision({
      title: decTitle.trim(),
      project: slugifyTitle(decProject || "taku"),
      chosen: decChosen.trim() || "Accepted",
      body: decBody.trim(),
    });
    savingDec = false;

    if (res.ok) {
      decTitle = "";
      decChosen = "";
      decBody = "";
      decisionDrawerOpen = false;
      toast.success(`Logged ${res.data.path || res.data.slug}`);
      await loadVisual();
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Save failed (${res.status})`);
  }
</script>

<div class="space-y-8">
  <header class="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
    <div class="space-y-1.5">
      <h1 class="font-editorial text-[28px] font-medium leading-[1.16] tracking-[-0.02em] text-ink">
        Visual Lab
      </h1>
      <p class="text-sm text-muted">
        Editorial social cards, code art, live SVG data charts, and native CLI diagrams.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <div class="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-rule bg-surface px-2.5 py-1">
        <span class="font-code text-[11px] text-muted">media/</span>
        <input
          type="text"
          bind:value={project}
          aria-label="Target project slug for visual saves"
          class="h-6 w-24 bg-transparent font-code text-xs text-ink"
        />
      </div>
      <Button variant="default" onclick={() => (decisionDrawerOpen = true)}>
        <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>Log Decision</span>
      </Button>
    </div>
  </header>

  <Tabs.Root
    value={labMode}
    onValueChange={(v) => {
      if (
        v === "card" ||
        v === "code" ||
        v === "chart" ||
        v === "canvas" ||
        v === "sketch" ||
        v === "diagram" ||
        v === "decisions"
      ) {
        labMode = v;
      }
    }}
    class="space-y-5"
  >
    <div class="flex flex-wrap items-center justify-between gap-4">
      <Tabs.List class="inline-flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-1">
        <Tabs.Trigger
          value="card"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <LayoutTemplate class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Social Card</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="code"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <Code2 class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Code Art</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="chart"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <BarChart3 class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Data Chart</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="canvas"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <GitFork class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Node Canvas</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="sketch"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <PenTool class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Sketch</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="diagram"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <Shapes class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>CLI Diagrams</span>
        </Tabs.Trigger>
        <Tabs.Trigger
          value="decisions"
          class="inline-flex cursor-pointer items-center gap-2 rounded-[4px] px-3 py-1.5 text-xs font-medium text-muted transition-[background-color,color] duration-110 hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
        >
          <span>Decisions ({decisions.length})</span>
        </Tabs.Trigger>
      </Tabs.List>
    </div>

    <Tabs.Content value="card">
      <div class="grid gap-6 border-t border-b border-rule py-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div class="space-y-4">
          <div class="space-y-1.5">
            <label for="card-kicker" class="text-xs font-medium text-ink-2">Source / Handle</label>
            <Input
              id="card-kicker"
              surface="sunken"
              bind:value={cardKicker}
              oninput={() => (cardEdited = true)}
              class="font-code text-xs"
            />
          </div>
          <div class="space-y-1.5">
            <label for="card-head" class="text-xs font-medium text-ink-2">Headline</label>
            <Textarea
              id="card-head"
              rows={2}
              surface="sunken"
              bind:value={cardHeadline}
              oninput={() => (cardEdited = true)}
            />
          </div>
          <div class="space-y-1.5">
            <label for="card-sub" class="text-xs font-medium text-ink-2">Supporting line</label>
            <Textarea
              id="card-sub"
              rows={3}
              surface="sunken"
              bind:value={cardSub}
              oninput={() => (cardEdited = true)}
            />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label for="card-foot" class="text-xs font-medium text-ink-2">Footer tag</label>
              <Input
                id="card-foot"
                surface="sunken"
                bind:value={cardFooter}
                oninput={() => (cardEdited = true)}
                class="font-code text-xs"
              />
            </div>
            <div class="space-y-1.5">
              <span class="block text-xs font-medium text-ink-2">Aspect</span>
              <div class="grid grid-cols-2 gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
                <button
                  type="button"
                  onclick={() => (cardRatio = "wide")}
                  class={cardRatio === "wide"
                    ? "cursor-pointer rounded-[4px] bg-surface py-1.5 text-xs font-medium text-ink shadow-[var(--shadow-control)]"
                    : "cursor-pointer rounded-[4px] py-1.5 text-xs text-muted hover:text-ink"}
                >
                  16:9
                </button>
                <button
                  type="button"
                  onclick={() => (cardRatio = "square")}
                  class={cardRatio === "square"
                    ? "cursor-pointer rounded-[4px] bg-surface py-1.5 text-xs font-medium text-ink shadow-[var(--shadow-control)]"
                    : "cursor-pointer rounded-[4px] py-1.5 text-xs text-muted hover:text-ink"}
                >
                  1:1
                </button>
              </div>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button variant="accent" loading={exportingPng} onclick={() => void exportSocialCardPng()}>
              <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Export PNG ({cardRatio === "wide" ? "1200×630" : "1080×1080"})</span>
            </Button>
            <Button variant="default" onclick={exportSocialCardSvg}>
              <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Export SVG</span>
            </Button>
            <Button
              variant="default"
              loading={savingVault}
              onclick={() => void saveToVaultMedia(cardHeadline, buildSocialCardSvg(), "svg")}
            >
              <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Save to Vault</span>
            </Button>
          </div>
        </div>

        <div class="canvas-dots flex min-h-[380px] items-center justify-center rounded-[var(--radius-panel)] border border-rule p-8">
          <div
            class={cn(
              "flex w-full flex-col justify-between rounded-[var(--radius-panel)] border border-rule-strong bg-surface p-8 shadow-[var(--shadow-panel)]",
              cardRatio === "wide" ? "aspect-[1200/630] max-w-[640px]" : "aspect-square max-w-[440px]",
            )}
          >
            <div class="space-y-3">
              <div class="h-1 w-10 rounded-full bg-accent"></div>
              <div class="font-code text-xs text-muted">{cardKicker}</div>
            </div>
            <div class="space-y-3 py-4">
              <h2 class="font-editorial text-3xl font-medium leading-[1.12] tracking-[-0.02em] text-ink">
                {cardHeadline}
              </h2>
              <p class="text-sm leading-relaxed text-ink-2">{cardSub}</p>
            </div>
            <div class="font-code text-xs text-muted">{cardFooter}</div>
          </div>
        </div>
      </div>
    </Tabs.Content>

    <Tabs.Content value="code">
      <div class="grid gap-6 border-t border-b border-rule py-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div class="space-y-4">
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <label for="code-file" class="text-xs font-medium text-ink-2">Filename</label>
              <Input
                id="code-file"
                surface="sunken"
                bind:value={codeFilename}
                oninput={() => (codeEdited = true)}
                class="font-code text-xs"
              />
            </div>
            <div class="space-y-1.5">
              <label for="code-lang" class="text-xs font-medium text-ink-2">Language</label>
              <Input
                id="code-lang"
                surface="sunken"
                bind:value={codeLang}
                oninput={() => (codeEdited = true)}
                class="font-code text-xs"
              />
            </div>
          </div>
          <div class="space-y-1.5">
            <label for="code-src" class="text-xs font-medium text-ink-2">Snippet</label>
            <Textarea
              id="code-src"
              rows={9}
              surface="sunken"
              bind:value={codeBody}
              oninput={() => (codeEdited = true)}
              class="font-code text-xs"
            />
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button variant="accent" onclick={exportCodeCardSvg}>
              <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Export SVG</span>
            </Button>
            <Button
              variant="default"
              loading={savingVault}
              onclick={() => void saveToVaultMedia(codeFilename, buildCodeCardSvg(), "svg")}
            >
              <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Save to Vault</span>
            </Button>
          </div>
        </div>

        <div class="canvas-dots flex min-h-[360px] items-center justify-center rounded-[var(--radius-panel)] border border-rule p-8">
          <div class="w-full max-w-[680px] overflow-hidden rounded-[var(--radius-panel)] border border-rule-strong bg-surface shadow-[var(--shadow-panel)]">
            <div class="flex items-center justify-between border-b border-rule px-4 py-2.5 font-code text-xs">
              <span class="text-ink">{codeFilename}</span>
              <span class="text-accent-ink">{codeLang}</span>
            </div>
            <pre class="overflow-x-auto p-5 font-code text-xs leading-relaxed text-ink">{codeBody}</pre>
          </div>
        </div>
      </div>
    </Tabs.Content>

    <Tabs.Content value="chart">
      <div class="grid gap-6 border-t border-b border-rule py-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div class="space-y-4">
          <div class="space-y-1.5">
            <label for="chart-title" class="text-xs font-medium text-ink-2">Chart title</label>
            <Input id="chart-title" surface="sunken" bind:value={chartTitle} />
          </div>
          <div class="space-y-1.5">
            <span class="block text-xs font-medium text-ink-2">Chart type</span>
            <div class="grid grid-cols-2 gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
              <button
                type="button"
                onclick={() => (chartType = "bar")}
                class={chartType === "bar"
                  ? "cursor-pointer rounded-[4px] bg-surface py-1.5 text-xs font-medium text-ink shadow-[var(--shadow-control)]"
                  : "cursor-pointer rounded-[4px] py-1.5 text-xs text-muted hover:text-ink"}
              >
                Bar
              </button>
              <button
                type="button"
                onclick={() => (chartType = "line")}
                class={chartType === "line"
                  ? "cursor-pointer rounded-[4px] bg-surface py-1.5 text-xs font-medium text-ink shadow-[var(--shadow-control)]"
                  : "cursor-pointer rounded-[4px] py-1.5 text-xs text-muted hover:text-ink"}
              >
                Line
              </button>
            </div>
          </div>
          <div class="space-y-1.5">
            <label for="chart-csv" class="text-xs font-medium text-ink-2">Data (label, value per line)</label>
            <Textarea id="chart-csv" rows={7} surface="sunken" bind:value={chartCsv} class="font-code text-xs" />
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button variant="accent" onclick={exportChartSvg}>
              <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Export SVG</span>
            </Button>
            <Button
              variant="default"
              loading={savingVault}
              onclick={() => void saveToVaultMedia(chartTitle, buildChartSvg(), "svg")}
            >
              <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Save to Vault</span>
            </Button>
          </div>
        </div>

        <div class="canvas-dots flex min-h-[360px] items-center justify-center rounded-[var(--radius-panel)] border border-rule p-6">
          <div class="w-full max-w-[680px] rounded-[var(--radius-panel)] border border-rule-strong bg-surface p-6 shadow-[var(--shadow-panel)]">
            <h2 class="mb-4 font-editorial text-xl font-medium text-ink">{chartTitle}</h2>
            <svg viewBox="0 0 600 220" class="w-full" role="img" aria-label={chartTitle}>
              <line x1="24" y1="184" x2="576" y2="184" stroke="var(--rule-strong)" stroke-width="1" />
              {#if chartType === "bar"}
                {#each parsedChart.rows as row, i (row.label + i)}
                  <rect
                    x={row.x}
                    y={row.y}
                    width={row.barW}
                    height={row.barH}
                    rx="4"
                    fill="var(--accent)"
                  />
                  <text
                    x={row.cx}
                    y="204"
                    text-anchor="middle"
                    fill="var(--muted)"
                    font-size="11"
                  >
                    {row.label}
                  </text>
                {/each}
              {:else}
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  stroke-width="2.5"
                  points={parsedChart.polylinePoints}
                />
                {#each parsedChart.rows as row, i (row.label + i)}
                  <circle cx={row.cx} cy={row.y} r="4.5" fill="var(--accent)" />
                  <text
                    x={row.cx}
                    y="204"
                    text-anchor="middle"
                    fill="var(--muted)"
                    font-size="11"
                  >
                    {row.label}
                  </text>
                {/each}
              {/if}
            </svg>
          </div>
        </div>
      </div>
    </Tabs.Content>

    <Tabs.Content value="canvas" class="space-y-4 border-t border-b border-rule py-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <form
          onsubmit={(e) => {
            e.preventDefault();
            addCanvasNode();
          }}
          class="flex items-center gap-2"
        >
          <Input
            surface="surface"
            bind:value={newNodeLabel}
            placeholder="New node label..."
            class="h-8.5 w-48 text-xs"
          />
          <Button type="submit" variant="default" size="sm" class="h-8.5">
            <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Add Node</span>
          </Button>
        </form>
        <div class="flex items-center gap-2">
          <Button variant="default" size="sm" onclick={() => downloadSvg(buildNodeCanvasSvg(), "node-canvas.svg")}>
            <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Export SVG</span>
          </Button>
          <Button
            variant="accent"
            size="sm"
            loading={savingVault}
            onclick={() => void saveToVaultMedia("node-canvas", buildNodeCanvasSvg(), "svg")}
          >
            <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Save to Vault</span>
          </Button>
        </div>
      </div>

      <div class="canvas-dots rounded-[var(--radius-panel)] border border-rule p-3">
        <svg
          viewBox="0 0 680 340"
          class="h-[340px] w-full select-none"
          role="img"
          aria-label="Interactive node canvas"
          onpointermove={(e) => {
            if (!draggingNodeId) return;
            const svg = e.currentTarget;
            const rect = svg.getBoundingClientRect();
            const nx = Math.max(70, Math.min(610, ((e.clientX - rect.left) / rect.width) * 680));
            const ny = Math.max(32, Math.min(308, ((e.clientY - rect.top) / rect.height) * 340));
            canvasNodes = canvasNodes.map((n) =>
              n.id === draggingNodeId ? { ...n, x: nx, y: ny } : n,
            );
          }}
          onpointerup={() => (draggingNodeId = null)}
        >
          {#each canvasEdges as edge, idx (idx)}
            {#if canvasNodes.find((n) => n.id === edge.from) && canvasNodes.find((n) => n.id === edge.to)}
              <line
                x1={canvasNodes.find((n) => n.id === edge.from)?.x ?? 0}
                y1={canvasNodes.find((n) => n.id === edge.from)?.y ?? 0}
                x2={canvasNodes.find((n) => n.id === edge.to)?.x ?? 0}
                y2={canvasNodes.find((n) => n.id === edge.to)?.y ?? 0}
                stroke="var(--accent)"
                stroke-width="2"
              />
            {/if}
          {/each}
          {#each canvasNodes as node (node.id)}
            <g
              role="button"
              tabindex="0"
              onpointerdown={() => (draggingNodeId = node.id)}
              class="cursor-grab active:cursor-grabbing"
            >
              <rect
                x={node.x - 64}
                y={node.y - 24}
                width="128"
                height="48"
                rx="8"
                fill="var(--surface)"
                stroke={draggingNodeId === node.id ? "var(--accent)" : "var(--rule-strong)"}
                stroke-width="1.5"
              />
              <text
                x={node.x}
                y={node.y + 4}
                text-anchor="middle"
                fill="var(--ink)"
                font-size="12"
              >
                {node.label}
              </text>
            </g>
          {/each}
        </svg>
      </div>
    </Tabs.Content>

    <Tabs.Content value="sketch" class="space-y-4 border-t border-b border-rule py-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="inline-flex gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
          <button
            type="button"
            onclick={() => (sketchTool = "pen")}
            class={sketchTool === "pen"
              ? "inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] bg-surface px-2.5 py-1 text-xs font-medium text-ink shadow-[var(--shadow-control)]"
              : "inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs text-muted hover:text-ink"}
          >
            <PenTool class="h-3.5 w-3.5" />
            <span>Pen</span>
          </button>
          <button
            type="button"
            onclick={() => (sketchTool = "eraser")}
            class={sketchTool === "eraser"
              ? "inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] bg-surface px-2.5 py-1 text-xs font-medium text-ink shadow-[var(--shadow-control)]"
              : "inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs text-muted hover:text-ink"}
          >
            <Eraser class="h-3.5 w-3.5" />
            <span>Eraser</span>
          </button>
        </div>
        <div class="flex items-center gap-2">
          <Button variant="ghost" size="sm" onclick={clearSketch}>
            <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Clear</span>
          </Button>
          <Button
            variant="accent"
            size="sm"
            loading={savingVault}
            onclick={() => {
              if (!sketchCanvas) return;
              void saveToVaultMedia("sketch-board", sketchCanvas.toDataURL("image/png"), "canvas");
            }}
          >
            <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Save PNG to Vault</span>
          </Button>
        </div>
      </div>

      <canvas
        bind:this={sketchCanvas}
        width={960}
        height={380}
        onpointerdown={startSketch}
        onpointermove={moveSketch}
        onpointerup={endSketch}
        onpointerleave={endSketch}
        class="h-[360px] w-full cursor-crosshair rounded-[var(--radius-panel)] border border-rule bg-surface touch-none"
      ></canvas>
    </Tabs.Content>

    <Tabs.Content value="diagram" class="space-y-4">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 pb-1">
        <span class="text-xs font-medium text-muted">Native CLIs:</span>
        {#each visibleTools as t (t.name)}
          <div class="inline-flex items-center gap-1.5 text-xs" title={t.path || "not installed"}>
            <span class="font-code text-ink-2">{t.name}</span>
            <Badge variant={!toolsOffline && t.installed ? "ok" : "muted"}>
              {toolsOffline ? "offline" : t.installed ? "ready" : "missing"}
            </Badge>
          </div>
        {/each}
      </div>
      <PaneGroup
        direction="horizontal"
        autoSaveId="taku-visual-panes"
        class="min-h-[440px] border-t border-b border-rule"
      >
        <Pane defaultSize={46} minSize={32} class="flex min-w-0 flex-col bg-surface py-5 pr-5 pl-1">
          <form onsubmit={(e) => void handleRender(e)} class="flex h-full flex-col gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
                {#each VISUAL_TOOLS as t (t)}
                  <button
                    type="button"
                    onclick={() => (tool = t)}
                    class={cn(
                      "cursor-pointer rounded-[4px] px-2.5 py-1 font-code text-xs transition-[background-color,color] duration-110",
                      tool === t
                        ? "bg-surface font-medium text-ink shadow-[var(--shadow-control)]"
                        : "text-muted hover:text-ink",
                    )}
                  >
                    {t}
                  </button>
                {/each}
              </div>

              <Input
                type="text"
                surface="sunken"
                bind:value={project}
                placeholder="project"
                aria-label="Project slug"
                class="h-8 w-28 font-code text-xs"
              />
              <Input
                type="text"
                surface="sunken"
                bind:value={name}
                placeholder="asset name"
                aria-label="Asset name"
                class="h-8 w-36 font-code text-xs"
              />
            </div>

            <Textarea
              rows={12}
              surface="sunken"
              bind:value={source}
              aria-label="Visual source"
              class="min-h-[260px] flex-1 font-code text-xs leading-relaxed"
            />

            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button type="submit" variant="accent" loading={rendering}>
                {#if rendering}
                  <Loader2 class="h-3.5 w-3.5 animate-spin" />
                {:else}
                  <Sparkles class="h-3.5 w-3.5" strokeWidth={1.85} />
                {/if}
                <span>{rendering ? "Rendering..." : "Render / Save Source"}</span>
              </Button>
              {#if renderResult?.source_path}
                <a
                  href={obsidianUrl(renderResult.source_path)}
                  class="inline-flex items-center gap-1.5 text-xs text-accent-ink hover:underline"
                >
                  <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
                  <span>Open source</span>
                </a>
              {/if}
            </div>

            {#if renderResult?.stderr}
              <div class="space-y-1.5 rounded-[var(--radius-control)] border border-danger/40 bg-danger-soft p-3 text-xs">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-code font-medium text-danger">
                    {tool} failed (exit {renderResult.exit_code ?? 1}{renderResult.error_line ? `, line ${renderResult.error_line}` : ""})
                  </span>
                  <button
                    type="button"
                    onclick={async () => {
                      if (!renderResult?.stderr) return;
                      await navigator.clipboard.writeText(renderResult.stderr);
                      toast.success("Copied compiler error");
                    }}
                    class="cursor-pointer font-code text-[11px] text-ink underline"
                  >
                    Copy error
                  </button>
                </div>
                <pre class="overflow-x-auto whitespace-pre-wrap font-code text-[11px] text-danger">{renderResult.stderr}</pre>
              </div>
            {/if}
          </form>
        </Pane>

        <PaneResizer class="taku-resizer" />

        <Pane defaultSize={54} minSize={34} class="canvas-dots flex min-w-0 flex-col">
          <div class="flex items-center justify-between border-b border-rule bg-canvas/85 px-4 py-2 font-code text-[11px] text-muted">
            <span>Live diagram canvas</span>
            <span class="truncate">{previewLabel || (inlineSvg ? "inline svg" : "ready")}</span>
          </div>

          <div class="flex flex-1 items-center justify-center overflow-auto p-6">
            {#if inlineSvg}
              <div class="max-w-full rounded-[var(--radius-panel)] border border-rule bg-surface p-4 shadow-[var(--shadow-panel)]">
                {@html inlineSvg}
              </div>
            {:else if previewSrc}
              <img
                src={previewSrc}
                alt={previewLabel || "Rendered visual preview"}
                class="max-h-[360px] max-w-full rounded-[var(--radius-panel)] border border-rule bg-surface object-contain p-3 shadow-[var(--shadow-panel)]"
              />
            {:else}
              <p class="font-code text-xs text-muted">
                Run D2, Typst, Freeze, or paste raw SVG to render live.
              </p>
            {/if}
          </div>
        </Pane>
      </PaneGroup>
    </Tabs.Content>

    <Tabs.Content value="decisions" class="space-y-4 border-t border-rule pt-5">
      {#if decisions.length > 0}
        <ul class="divide-y divide-rule border-t border-b border-rule">
          {#each decisions as d (d.slug)}
            <li class="flex flex-col gap-2 px-1.5 py-4 transition-colors duration-100 hover:bg-surface/65 sm:flex-row sm:items-baseline sm:justify-between">
              <div class="min-w-0 space-y-1">
                <div class="flex flex-wrap items-baseline gap-2.5">
                  <h3 class="font-editorial text-lg font-medium text-ink">{d.title || d.slug}</h3>
                  {#if d.chosen}
                    <Badge variant="accent" class="whitespace-normal break-words">{d.chosen}</Badge>
                  {/if}
                </div>
                {#if d.body}
                  <div class="taku-markdown max-w-[68ch] space-y-2 text-sm leading-relaxed text-ink-2">
                    <SvelteMarkdown source={d.body} />
                  </div>
                {/if}
              </div>
              <div class="flex shrink-0 items-center gap-3 font-code text-[11px] text-muted">
                <span>{d.project}</span>
                {#if d.date}
                  <span class="tabular-nums">{d.date}</span>
                {/if}
                <a
                  href={obsidianUrl(d.path || `decisions/${d.slug}.md`)}
                  class="inline-flex items-center gap-1 text-accent-ink hover:underline"
                >
                  <ExternalLink class="h-3 w-3 shrink-0" strokeWidth={1.85} />
                  <span>Obsidian</span>
                </a>
                {#if confirmDeleteDecisionSlug === d.slug}
                  <Button variant="danger" size="sm" onclick={() => void confirmRemoveDecision(d.slug)}>
                    Confirm
                  </Button>
                  <button
                    type="button"
                    onclick={() => (confirmDeleteDecisionSlug = null)}
                    class="cursor-pointer font-code text-[10px] text-muted hover:text-ink"
                  >
                    Cancel
                  </button>
                {:else}
                  <button
                    type="button"
                    onclick={() => (confirmDeleteDecisionSlug = d.slug)}
                    aria-label={`Delete decision ${d.title || d.slug}`}
                    title="Delete decision"
                    class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-4">
          <p class="text-sm text-muted">
            {toolsOffline
              ? "Start taku-backend to load design decisions."
              : "No design decisions logged yet."}
          </p>
          <Button variant="ghost" size="sm" onclick={() => (decisionDrawerOpen = true)}>
            <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Log Decision</span>
          </Button>
        </div>
      {/if}
    </Tabs.Content>
  </Tabs.Root>

  {#if visualPresets.length > 0 && labMode !== "decisions"}
    <section class="space-y-2.5 border-t border-rule pt-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-sm font-medium text-ink">Starter Export Presets</h2>
        <span class="font-code text-[11px] text-muted">1-click source generation ({app.isDark ? "ink" : "paper"} theme)</span>
      </div>
      <div class="flex flex-wrap gap-2">
        {#each visualPresets as preset (preset.id)}
          <button
            type="button"
            onclick={() => void applyVisualPreset(preset)}
            title={preset.hint}
            class="cursor-pointer rounded-[var(--radius-control)] border border-rule bg-surface px-3 py-1.5 text-left text-xs text-ink-2 transition-colors hover:border-accent hover:text-ink"
          >
            <span class="font-medium text-ink">{preset.name}</span>
            <span class="ml-1.5 font-code text-[10px] text-muted">{preset.dimensions}</span>
          </button>
        {/each}
      </div>
      {#if presetOutput}
        <div class="space-y-1.5 rounded-[var(--radius-panel)] border border-rule bg-sunken p-3 text-xs">
          <div class="flex items-center justify-between gap-2">
            <span class="font-code font-medium text-ink">{presetOutput.filename} ({presetOutput.tool})</span>
            <button
              type="button"
              onclick={() => (presetOutput = null)}
              class="cursor-pointer font-code text-[11px] text-muted hover:text-ink"
            >
              dismiss
            </button>
          </div>
          <pre class="max-h-40 overflow-auto whitespace-pre-wrap font-code text-[11px] text-ink-2">{presetOutput.source}</pre>
        </div>
      {/if}
    </section>
  {/if}

  {#if imageAssets.length > 0 && labMode !== "decisions"}
    <section class="space-y-3 pt-2">
      <div class="flex items-baseline justify-between">
        <h2 class="text-sm font-medium text-ink">Saved Vault Media Gallery</h2>
        <span class="font-code text-[11px] text-muted tabular-nums">{imageAssets.length} visuals</span>
      </div>
      <div class="flex gap-3 overflow-x-auto pb-1">
        {#each imageAssets as asset (asset.path)}
          <div class="relative flex h-24 w-44 shrink-0 flex-col justify-between rounded-[var(--radius-panel)] border bg-surface p-2 transition-[border-color,background-color] duration-110 {previewLabel === `${asset.project}/${asset.filename}` ? 'border-accent shadow-[var(--shadow-control)]' : 'border-rule'}">
            <button
              type="button"
              onclick={() => {
                previewSrc = mediaFileUrl(asset.project, asset.filename);
                previewLabel = `${asset.project}/${asset.filename}`;
                zoomAsset = asset;
                zoomScale = 1;
              }}
              class="flex h-14 w-full cursor-pointer items-center justify-center"
            >
              <img
                src={mediaFileUrl(asset.project, asset.filename)}
                alt={`${asset.project}/${asset.filename}`}
                class="h-14 w-full object-contain"
              />
            </button>
            <div class="flex items-center justify-between gap-1">
              <span class="min-w-0 flex-1 truncate font-code text-[10px] text-muted">
                {asset.project}/{asset.filename}
              </span>
              {#if confirmDeleteVisualPath === asset.path}
                <button
                  type="button"
                  onclick={() => void confirmRemoveVisual(asset)}
                  class="cursor-pointer rounded-[3px] bg-danger px-1.5 py-0.5 font-code text-[10px] text-canvas"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onclick={() => (confirmDeleteVisualPath = null)}
                  class="cursor-pointer font-code text-[10px] text-muted"
                >
                  No
                </button>
              {:else}
                <button
                  type="button"
                  onclick={() => (confirmDeleteVisualPath = asset.path)}
                  aria-label={`Delete ${asset.project}/${asset.filename}`}
                  title="Delete visual"
                  class="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 class="h-3 w-3" strokeWidth={1.85} />
                </button>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  <Dialog.Root
    open={zoomAsset !== null}
    onOpenChange={(open) => {
      if (!open) zoomAsset = null;
    }}
  >
    <Dialog.Portal>
      <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
      <Dialog.Content
        class="taku-overlay-anim fixed left-1/2 top-1/2 z-50 flex max-h-[88vh] w-[min(92vw,920px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
      >
        {#if zoomAsset}
          <div class="flex items-center justify-between border-b border-rule px-4 py-3 text-xs">
            <span class="truncate font-code text-ink">{zoomAsset.project}/{zoomAsset.filename}</span>
            <div class="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onclick={() => {
                  zoomScale = zoomScale === 1 ? 1.5 : 1;
                }}
              >
                {zoomScale === 1 ? "Zoom 150%" : "Fit 100%"}
              </Button>
              <a
                href={mediaFileUrl(zoomAsset.project, zoomAsset.filename)}
                download={zoomAsset.filename}
                class="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] border border-rule bg-surface px-2 text-xs text-ink hover:bg-raised"
              >
                <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Download</span>
              </a>
              <Dialog.Close
                class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
                aria-label="Close lightbox"
              >
                <X class="h-4 w-4" strokeWidth={1.85} />
              </Dialog.Close>
            </div>
          </div>
          <div class="flex flex-1 items-center justify-center overflow-auto bg-canvas p-6">
            <img
              src={mediaFileUrl(zoomAsset.project, zoomAsset.filename)}
              alt={`${zoomAsset.project}/${zoomAsset.filename}`}
              style="transform: scale({zoomScale}); transform-origin: center;"
              class="max-h-[70vh] max-w-full object-contain transition-transform duration-150"
            />
          </div>
        {/if}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
</div>

<Dialog.Root bind:open={decisionDrawerOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <Dialog.Title class="font-editorial text-xl font-medium tracking-[-0.01em] text-ink">
          Log design decision
        </Dialog.Title>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-110 hover:bg-raised hover:text-ink"
          aria-label="Close drawer"
        >
          <X class="h-4 w-4" strokeWidth={1.85} />
        </Dialog.Close>
      </div>

      <form
        onsubmit={(e) => void handleCreateDecision(e)}
        class="flex-1 space-y-5 overflow-y-auto px-6 py-5"
      >
        <Dialog.Description class="text-sm leading-relaxed text-muted">
          Saved as a plain Markdown note under StudioVault decisions and indexed in FTS5.
        </Dialog.Description>

        <div class="space-y-1.5">
          <label for="dec-title" class="text-xs font-medium text-ink-2">Decision title</label>
          <Input
            id="dec-title"
            type="text"
            required
            surface="sunken"
            bind:value={decTitle}
            placeholder="Use D2 for architecture diagrams"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label for="dec-project" class="text-xs font-medium text-ink-2">Project</label>
            <Input
              id="dec-project"
              type="text"
              surface="sunken"
              bind:value={decProject}
              class="font-code text-xs"
            />
          </div>
          <div class="space-y-1.5">
            <label for="dec-chosen" class="text-xs font-medium text-ink-2">Chosen option</label>
            <Input
              id="dec-chosen"
              type="text"
              surface="sunken"
              bind:value={decChosen}
              placeholder="d2"
              class="font-code text-xs"
            />
          </div>
        </div>

        <div class="space-y-1.5">
          <label for="dec-body" class="text-xs font-medium text-ink-2">Context and trade-offs</label>
          <Textarea
            id="dec-body"
            rows={5}
            surface="sunken"
            bind:value={decBody}
            placeholder="Why this option won and what it trades away..."
          />
        </div>

        <Button type="submit" variant="accent" loading={savingDec}>
          {#if savingDec}
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
          {/if}
          <span>{savingDec ? "Saving..." : "Save Decision"}</span>
        </Button>
      </form>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
