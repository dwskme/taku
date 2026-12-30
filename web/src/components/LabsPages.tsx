import { createEffect, createSignal } from "solid-js";
import {
  type DecisionRecord,
  type JobRun,
  type MediaAsset,
  type ToolStatus,
  type VisualRenderResult,
  type VisualTool,
  createDecision,
  createStoryboard,
  fetchDecisions,
  fetchJobs,
  fetchMedia,
  fetchToolsStatus,
  mediaFileUrl,
  mediaFileUrlFromPath,
  renderVisual,
  slugifyTitle,
  triggerHook,
} from "../lib/api";
import { obsidianUrl } from "../lib/obsidian";

const VISUAL_TOOLS: ReadonlyArray<VisualTool> = ["d2", "typst", "freeze", "takumi"];
const FALLBACK_TOOLS = ["takumi", "typst", "d2", "freeze", "qmd"];

const STARTER_D2 = `vault: ~/StudioVault (Markdown + YAML)
engine: Taku Blood API (127.0.0.1:4177)
ui: Solid 2.0 Atelier

ui -> engine: HTTP /api
engine -> vault: Read / Write + FTS5`;

function isImageFile(filename: string): boolean {
  return /\.(svg|png|jpe?g|webp|gif)$/i.test(filename);
}

function isVideoFile(filename: string): boolean {
  return /\.(mp4|webm|mov)$/i.test(filename);
}

function isAudioFile(filename: string): boolean {
  return /\.(wav|mp3|m4a|ogg)$/i.test(filename);
}

export function VisualPage() {
  const [tools, setTools] = createSignal<ToolStatus[]>([]);
  const [toolsOffline, setToolsOffline] = createSignal(false);

  const [tool, setTool] = createSignal<VisualTool>("d2");
  const [project, setProject] = createSignal("taku");
  const [name, setName] = createSignal("architecture");
  const [source, setSource] = createSignal(STARTER_D2);
  const [rendering, setRendering] = createSignal(false);
  const [renderResult, setRenderResult] = createSignal<VisualRenderResult | null>(null);
  const [renderNote, setRenderNote] = createSignal("");
  const [previewSrc, setPreviewSrc] = createSignal<string | null>(null);
  const [previewLabel, setPreviewLabel] = createSignal("");

  const [assets, setAssets] = createSignal<MediaAsset[]>([]);
  const [decisions, setDecisions] = createSignal<DecisionRecord[]>([]);
  const [showDecisionForm, setShowDecisionForm] = createSignal(false);
  const [decTitle, setDecTitle] = createSignal("");
  const [decProject, setDecProject] = createSignal("taku");
  const [decChosen, setDecChosen] = createSignal("");
  const [decBody, setDecBody] = createSignal("");
  const [savingDec, setSavingDec] = createSignal(false);
  const [decNote, setDecNote] = createSignal("");

  const loadVisual = async () => {
    const [toolsRes, decRes, mediaRes] = await Promise.all([
      fetchToolsStatus(),
      fetchDecisions(),
      fetchMedia(),
    ]);
    if (toolsRes.ok) {
      setTools(toolsRes.data);
      setToolsOffline(false);
    } else if (toolsRes.offline) {
      setToolsOffline(true);
    }
    if (decRes.ok) setDecisions(decRes.data);
    if (mediaRes.ok) {
      setAssets(mediaRes.data);
      if (!previewSrc()) {
        const firstImg = mediaRes.data.find((a) => isImageFile(a.filename));
        if (firstImg) {
          setPreviewSrc(mediaFileUrl(firstImg.project, firstImg.filename));
          setPreviewLabel(`${firstImg.project}/${firstImg.filename}`);
        }
      }
    }
  };

  createEffect(
    () => true,
    () => {
      void loadVisual();
    },
  );

  const inlineSvg = () => {
    const trimmed = source().trim();
    return trimmed.startsWith("<svg") && trimmed.endsWith("</svg>") ? trimmed : null;
  };

  const handleRender = async (e: Event) => {
    e.preventDefault();
    if (rendering()) return;
    setRendering(true);
    setRenderNote("Saving source and probing CLI…");
    const res = await renderVisual({
      tool: tool(),
      project: slugifyTitle(project()),
      name: slugifyTitle(name()),
      source: source(),
    });
    setRendering(false);

    if (res.ok) {
      setRenderResult(res.data);
      setRenderNote(res.data.note || `Status: ${res.data.status}`);
      if (res.data.output_path) {
        const url = mediaFileUrlFromPath(res.data.output_path);
        if (url && isImageFile(res.data.output_path)) {
          setPreviewSrc(`${url}?t=${Date.now()}`);
          setPreviewLabel(res.data.output_path);
        }
      }
      await loadVisual();
      return;
    }
    setRenderResult(null);
    if (res.offline) {
      setRenderNote("Offline · start taku-backend on 127.0.0.1:4177 to save or render visuals.");
      return;
    }
    setRenderNote(`Render failed (${res.status}): ${res.error}`);
  };

  const handleLogDecision = async (e: Event) => {
    e.preventDefault();
    if (savingDec() || !decTitle().trim()) return;
    setSavingDec(true);
    setDecNote("");
    const res = await createDecision({
      title: decTitle().trim(),
      project: slugifyTitle(decProject() || "taku"),
      chosen: decChosen().trim() || "Accepted",
      body: decBody().trim(),
    });
    setSavingDec(false);

    if (res.ok) {
      setDecTitle("");
      setDecChosen("");
      setDecBody("");
      setShowDecisionForm(false);
      setDecNote(`Logged ${res.data.path || res.data.slug}`);
      await loadVisual();
      return;
    }
    if (res.offline) {
      setDecNote("Offline · start taku-backend to write decisions.");
      return;
    }
    setDecNote(`Save failed (${res.status}): ${res.error}`);
  };

  const visibleTools = () => {
    const list = tools();
    if (list.length > 0) {
      return list.filter((t) => FALLBACK_TOOLS.includes(t.name.toLowerCase()));
    }
    return FALLBACK_TOOLS.map((n) => ({ name: n, category: "cli", installed: false, path: "" }));
  };

  const imageAssets = () => assets().filter((a) => isImageFile(a.filename));

  return (
    <div class="space-y-10">
      <header class="border-b hairline pb-6">
        <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          05 · Visual Lab
        </p>
        <h1 class="font-editorial mt-2 text-3xl font-normal">
          Editorial graphics, diagrams &amp; design decisions.
        </h1>
        <p class="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          Lightweight native CLIs — zero Chromium overhead.
        </p>
      </header>

      <section class="space-y-3">
        <div class="flex items-baseline justify-between">
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            CLI Toolbelt
          </h2>
          {toolsOffline() && (
            <span class="font-code text-[11px]" style={{ color: "var(--muted)" }}>
              offline · local preview
            </span>
          )}
        </div>
        <div class="flex flex-wrap gap-2">
          {visibleTools().map((t) => (
            <div
              class="inline-flex items-center gap-2 rounded-sm border hairline px-3 py-1.5 font-code text-xs"
              style={{ background: "var(--surface)" }}
              title={t.path || "not installed"}
            >
              <span>{t.name}</span>
              <span
                class="text-[10px] uppercase"
                style={{
                  color: toolsOffline()
                    ? "var(--muted)"
                    : t.installed
                      ? "var(--accent)"
                      : "var(--muted)",
                }}
              >
                {toolsOffline() ? "offline" : t.installed ? "installed" : "missing"}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section class="space-y-4 border-t hairline pt-8">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Diagram &amp; Card Workbench
          </h2>
          {renderResult()?.source_path && (
            <a
              href={obsidianUrl(renderResult()?.source_path)}
              class="font-code text-xs hover:underline"
              style={{ color: "var(--accent)" }}
            >
              Open Source in Obsidian ↗
            </a>
          )}
        </div>

        <div class="grid gap-6 lg:grid-cols-2">
          <form onSubmit={(e) => void handleRender(e)} class="space-y-3">
            <div class="flex flex-wrap items-center gap-2">
              <div
                class="flex gap-1 rounded-sm border hairline p-0.5"
                style={{ background: "var(--surface)" }}
              >
                {VISUAL_TOOLS.map((t) => (
                  <button
                    type="button"
                    onClick={() => setTool(t)}
                    class="rounded-sm px-2.5 py-1 font-code text-xs uppercase cursor-pointer"
                    style={{
                      background: tool() === t ? "var(--surface-raised)" : "transparent",
                      color: tool() === t ? "var(--ink)" : "var(--muted)",
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={project()}
                onInput={(e) => setProject(e.currentTarget.value)}
                placeholder="project"
                aria-label="Project slug"
                class="w-28 rounded-sm border hairline px-2.5 py-1.5 font-code text-xs focus:outline-none"
                style={{ background: "var(--surface)", color: "var(--ink)" }}
              />
              <input
                type="text"
                value={name()}
                onInput={(e) => setName(e.currentTarget.value)}
                placeholder="asset name"
                aria-label="Asset name"
                class="w-36 rounded-sm border hairline px-2.5 py-1.5 font-code text-xs focus:outline-none"
                style={{ background: "var(--surface)", color: "var(--ink)" }}
              />
            </div>

            <textarea
              rows={9}
              value={source()}
              onInput={(e) => setSource(e.currentTarget.value)}
              aria-label="Visual source"
              class="w-full rounded-sm border hairline p-3.5 font-code text-xs leading-relaxed focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />

            <div class="flex flex-wrap items-center justify-between gap-2">
              <button
                type="submit"
                disabled={rendering()}
                class="rounded-sm border hairline px-3.5 py-1.5 font-code text-xs cursor-pointer disabled:opacity-50"
                style={{ background: "var(--surface)", color: "var(--ink)" }}
              >
                {rendering() ? "Rendering…" : "Render / Save Source"}
              </button>
              {renderNote() && (
                <span class="font-code text-[11px]" style={{ color: "var(--muted)" }}>
                  {renderNote()}
                </span>
              )}
            </div>
          </form>

          <div
            class="flex min-h-[260px] flex-col rounded-sm border hairline p-4"
            style={{ background: "var(--surface)" }}
          >
            <div
              class="mb-3 flex items-center justify-between font-code text-[11px]"
              style={{ color: "var(--muted)" }}
            >
              <span class="uppercase">Live Visual Canvas</span>
              <span class="truncate">
                {previewLabel() || (inlineSvg() ? "inline svg" : "idle")}
              </span>
            </div>
            <div
              class="flex flex-1 items-center justify-center rounded-sm border hairline p-4 overflow-auto"
              style={{ background: "var(--bg)" }}
            >
              {inlineSvg() ? (
                <div class="max-w-full" innerHTML={inlineSvg() ?? ""} />
              ) : previewSrc() ? (
                <img
                  src={previewSrc() ?? ""}
                  alt={previewLabel() || "Rendered visual preview"}
                  class="max-h-72 max-w-full object-contain"
                />
              ) : (
                <p class="text-center font-code text-xs" style={{ color: "var(--muted)" }}>
                  Render a diagram or paste &lt;svg&gt;…&lt;/svg&gt; to preview live.
                </p>
              )}
            </div>
          </div>
        </div>

        {imageAssets().length > 0 && (
          <div class="flex gap-3 overflow-x-auto pt-2">
            {imageAssets().map((asset) => {
              const src = mediaFileUrl(asset.project, asset.filename);
              return (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewSrc(src);
                    setPreviewLabel(`${asset.project}/${asset.filename}`);
                  }}
                  class="flex w-36 shrink-0 flex-col gap-1.5 rounded-sm border hairline p-2 text-left cursor-pointer"
                  style={{ background: "var(--surface)" }}
                >
                  <img
                    src={src}
                    alt={asset.filename}
                    class="h-16 w-full rounded-sm object-contain"
                    style={{ background: "var(--bg)" }}
                  />
                  <span class="truncate font-code text-[10px]" style={{ color: "var(--muted)" }}>
                    {asset.filename}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section class="space-y-4 border-t hairline pt-8">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-baseline gap-3">
            <h2
              class="font-code text-xs uppercase tracking-widest"
              style={{ color: "var(--muted)" }}
            >
              Design Decisions
            </h2>
            {decNote() && (
              <span class="font-code text-[11px]" style={{ color: "var(--accent)" }}>
                {decNote()}
              </span>
            )}
          </div>
          <div class="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowDecisionForm(!showDecisionForm())}
              class="rounded-sm border hairline px-2.5 py-1 font-code text-xs cursor-pointer"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            >
              {showDecisionForm() ? "Close" : "+ Log Decision"}
            </button>
          </div>
        </div>

        {showDecisionForm() && (
          <form
            onSubmit={(e) => void handleLogDecision(e)}
            class="rounded-sm border hairline p-4 space-y-3"
            style={{ background: "var(--surface)" }}
          >
            <div class="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                required
                value={decTitle()}
                onInput={(e) => setDecTitle(e.currentTarget.value)}
                placeholder="Decision title"
                class="rounded-sm border hairline px-3 py-1.5 text-sm focus:outline-none"
                style={{ background: "var(--bg)", color: "var(--ink)" }}
              />
              <input
                type="text"
                value={decProject()}
                onInput={(e) => setDecProject(e.currentTarget.value)}
                placeholder="Project slug"
                class="rounded-sm border hairline px-3 py-1.5 font-code text-xs focus:outline-none"
                style={{ background: "var(--bg)", color: "var(--ink)" }}
              />
              <input
                type="text"
                value={decChosen()}
                onInput={(e) => setDecChosen(e.currentTarget.value)}
                placeholder="Chosen option"
                class="rounded-sm border hairline px-3 py-1.5 font-code text-xs focus:outline-none"
                style={{ background: "var(--bg)", color: "var(--ink)" }}
              />
            </div>
            <textarea
              rows={2}
              value={decBody()}
              onInput={(e) => setDecBody(e.currentTarget.value)}
              placeholder="Context & trade-offs…"
              class="w-full rounded-sm border hairline px-3 py-1.5 text-sm focus:outline-none"
              style={{ background: "var(--bg)", color: "var(--ink)" }}
            />
            <button
              type="submit"
              disabled={savingDec()}
              class="rounded-sm border hairline px-3 py-1 font-code text-xs cursor-pointer disabled:opacity-50"
              style={{ background: "var(--bg)", color: "var(--ink)" }}
            >
              {savingDec() ? "Saving…" : "Save Decision"}
            </button>
          </form>
        )}

        {decisions().length > 0 ? (
          <ul class="divide-y hairline border-t border-b hairline">
            {decisions().map((d) => (
              <li class="flex flex-col gap-1.5 py-3.5 sm:flex-row sm:items-baseline sm:justify-between">
                <div class="min-w-0 space-y-1">
                  <div class="flex flex-wrap items-baseline gap-2.5">
                    <span class="font-editorial text-lg">{d.title || d.slug}</span>
                    {d.chosen && (
                      <span class="font-code text-xs" style={{ color: "var(--accent)" }}>
                        {d.chosen}
                      </span>
                    )}
                  </div>
                  {d.body && (
                    <p class="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                      {d.body}
                    </p>
                  )}
                </div>
                <div class="flex shrink-0 items-center gap-3 font-code text-[11px]">
                  <span style={{ color: "var(--muted)" }}>
                    {d.project} · {d.date || d.status}
                  </span>
                  <a
                    href={obsidianUrl(d.path || `decisions/${d.slug}.md`)}
                    class="hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    Obsidian ↗
                  </a>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p class="border-t border-b hairline py-4 text-sm" style={{ color: "var(--muted)" }}>
            {toolsOffline()
              ? "Offline · start taku-backend to load design decisions."
              : "No design decisions logged yet."}
          </p>
        )}
      </section>
    </div>
  );
}

export function MediaPage() {
  const [project, setProject] = createSignal("taku");
  const [title, setTitle] = createSignal("Taku Beta 0.6 Walkthrough");
  const [hook, setHook] = createSignal("Plain Markdown vault, Blood backend, zero cloud lock-in.");
  const [stepsText, setStepsText] = createSignal(
    "Toggle live Desk focus items & inspect Kiroku strip\nRun Project Radar scan and open Studio card preview\nRender D2 diagram live & queue publish approval",
  );
  const [generating, setGenerating] = createSignal(false);
  const [storyPaths, setStoryPaths] = createSignal<{
    storyboard_path: string;
    tape_path: string;
  } | null>(null);
  const [storyNote, setStoryNote] = createSignal("");

  const [assets, setAssets] = createSignal<MediaAsset[]>([]);
  const [jobs, setJobs] = createSignal<JobRun[]>([]);
  const [offline, setOffline] = createSignal(false);
  const [hookName, setHookName] = createSignal("demo-render");
  const [triggering, setTriggering] = createSignal(false);
  const [hookNote, setHookNote] = createSignal("");

  const loadMediaLab = async () => {
    const [mediaRes, jobsRes] = await Promise.all([fetchMedia(), fetchJobs()]);
    const isOff = !mediaRes.ok && mediaRes.offline && !jobsRes.ok && jobsRes.offline;
    setOffline(isOff);
    if (mediaRes.ok) setAssets(mediaRes.data);
    if (jobsRes.ok) setJobs(jobsRes.data);
  };

  createEffect(
    () => true,
    () => {
      void loadMediaLab();
    },
  );

  const parsedSteps = () =>
    stepsText()
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

  const beats = () => {
    const steps = parsedSteps();
    return [
      { time: "0:00–0:05", label: "Hook", copy: hook().trim() || "State the concrete problem." },
      {
        time: "0:05–0:35",
        label: "Core Flow",
        copy: steps[0] || "Walk through the live workflow.",
      },
      { time: "0:35–0:50", label: "Proof", copy: steps[1] || "Show real output or benchmark." },
      { time: "0:50–0:60", label: "CTA", copy: steps[2] || "Link repo & invite honest feedback." },
    ];
  };

  const handleStoryboard = async (e: Event) => {
    e.preventDefault();
    if (generating()) return;
    setGenerating(true);
    setStoryNote("");

    const res = await createStoryboard({
      project: slugifyTitle(project()),
      title: title().trim() || "Product Demo",
      hook: hook().trim(),
      demo_steps: parsedSteps(),
    });
    setGenerating(false);

    if (res.ok) {
      setStoryPaths(res.data);
      setStoryNote("Generated 45–60s storyboard + Charmbracelet VHS .tape.");
      await loadMediaLab();
      return;
    }
    setStoryPaths(null);
    if (res.offline) {
      setStoryNote("Offline · start taku-backend on 127.0.0.1:4177 to generate storyboard files.");
      return;
    }
    setStoryNote(`Generation failed (${res.status}): ${res.error}`);
  };

  const handleTriggerHook = async (e: Event) => {
    e.preventDefault();
    const name = slugifyTitle(hookName());
    if (triggering() || !name) return;
    setTriggering(true);
    setHookNote("");
    const res = await triggerHook(name);
    setTriggering(false);

    if (res.ok) {
      setHookNote(`Recorded job #${String(res.data.id)} (${res.data.status}).`);
      await loadMediaLab();
      return;
    }
    if (res.offline) {
      setHookNote("Offline · start taku-backend to trigger Dagu/n8n hooks.");
      return;
    }
    setHookNote(`Hook failed (${res.status}): ${res.error}`);
  };

  return (
    <div class="space-y-10">
      <header class="border-b hairline pb-6">
        <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          07 · Offline Media Lab
        </p>
        <h1 class="font-editorial mt-2 text-3xl font-normal">
          Repeatable 45–60s product showcase videos.
        </h1>
        <p class="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          100% offline Apple Silicon pipeline: Cap + VHS + Kokoro-82M + Parakeet-MLX + FFmpeg (~0 MB
          idle RAM).
        </p>
      </header>

      <section class="space-y-4">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            4-Beat 45–60s Storyboard Timeline
          </h2>
          {storyPaths()?.storyboard_path && (
            <a
              href={obsidianUrl(storyPaths()?.storyboard_path)}
              class="font-code text-xs hover:underline"
              style={{ color: "var(--accent)" }}
            >
              Open Storyboard in Obsidian ↗
            </a>
          )}
        </div>

        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {beats().map((beat) => (
            <div
              class="flex flex-col gap-1.5 rounded-sm border hairline p-3.5"
              style={{ background: "var(--surface)" }}
            >
              <div class="flex items-baseline justify-between font-code text-[11px]">
                <span style={{ color: "var(--accent)" }}>{beat.time}</span>
                <span style={{ color: "var(--muted)" }}>{beat.label}</span>
              </div>
              <p class="text-xs leading-relaxed">{beat.copy}</p>
            </div>
          ))}
        </div>

        <form onSubmit={(e) => void handleStoryboard(e)} class="space-y-3 pt-2">
          <div class="grid gap-3 sm:grid-cols-[160px_1fr]">
            <input
              type="text"
              value={project()}
              onInput={(e) => setProject(e.currentTarget.value)}
              placeholder="project slug"
              aria-label="Project slug"
              class="rounded-sm border hairline px-3 py-1.5 font-code text-xs focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />
            <input
              type="text"
              value={title()}
              onInput={(e) => setTitle(e.currentTarget.value)}
              placeholder="Demo title"
              aria-label="Demo title"
              class="rounded-sm border hairline px-3 py-1.5 text-sm focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />
          </div>
          <input
            type="text"
            value={hook()}
            onInput={(e) => setHook(e.currentTarget.value)}
            placeholder="Opening 5s hook"
            aria-label="Opening hook"
            class="w-full rounded-sm border hairline px-3 py-1.5 text-sm focus:outline-none"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          />
          <textarea
            rows={3}
            value={stepsText()}
            onInput={(e) => setStepsText(e.currentTarget.value)}
            placeholder="One demo beat per line…"
            aria-label="Demo steps"
            class="w-full rounded-sm border hairline px-3 py-2 font-code text-xs leading-relaxed focus:outline-none"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          />
          <div class="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={generating()}
              class="rounded-sm border hairline px-3.5 py-1.5 font-code text-xs cursor-pointer disabled:opacity-50"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            >
              {generating() ? "Generating…" : "Generate Storyboard + .tape"}
            </button>
            {storyNote() && (
              <span class="font-code text-xs" style={{ color: "var(--muted)" }}>
                {storyNote()}
              </span>
            )}
          </div>
        </form>

        {storyPaths() && (
          <div
            class="rounded-sm border hairline px-4 py-3 font-code text-xs space-y-1"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          >
            <div>storyboard: {storyPaths()?.storyboard_path}</div>
            <div>vhs tape: {storyPaths()?.tape_path}</div>
          </div>
        )}
      </section>

      <section class="space-y-4 border-t hairline pt-8">
        <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          Vault Media Assets
        </h2>
        {assets().length > 0 ? (
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {assets().map((asset) => {
              const url = mediaFileUrl(asset.project, asset.filename);
              return (
                <div
                  class="flex flex-col gap-2.5 rounded-sm border hairline p-3.5"
                  style={{ background: "var(--surface)" }}
                >
                  {isImageFile(asset.filename) && (
                    <img
                      src={url}
                      alt={asset.filename}
                      class="h-32 w-full rounded-sm border hairline object-contain p-1"
                      style={{ background: "var(--bg)" }}
                    />
                  )}
                  {isVideoFile(asset.filename) && (
                    <video
                      controls
                      src={url}
                      class="h-32 w-full rounded-sm border hairline bg-black"
                    >
                      <track kind="captions" />
                    </video>
                  )}
                  {isAudioFile(asset.filename) && (
                    <audio controls src={url} class="w-full">
                      <track kind="captions" />
                    </audio>
                  )}
                  <div class="flex items-baseline justify-between gap-2">
                    <span class="truncate font-code text-xs">{asset.filename}</span>
                    <span class="shrink-0 font-code text-[10px]" style={{ color: "var(--muted)" }}>
                      {asset.project} · {asset.kind}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p class="border-t border-b hairline py-4 text-sm" style={{ color: "var(--muted)" }}>
            {offline()
              ? "Offline · start taku-backend to browse vault media assets."
              : "No media assets in ~/StudioVault/media/ yet."}
          </p>
        )}
      </section>

      <section class="space-y-4 border-t hairline pt-8">
        <div class="flex items-baseline justify-between">
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Automation &amp; Webhooks (Dagu / n8n)
          </h2>
          {hookNote() && (
            <span class="font-code text-[11px]" style={{ color: "var(--accent)" }}>
              {hookNote()}
            </span>
          )}
        </div>

        <form onSubmit={(e) => void handleTriggerHook(e)} class="flex max-w-md gap-2">
          <input
            type="text"
            value={hookName()}
            onInput={(e) => setHookName(e.currentTarget.value)}
            placeholder="webhook name"
            aria-label="Webhook name"
            class="flex-1 rounded-sm border hairline px-3 py-1.5 font-code text-xs focus:outline-none"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          />
          <button
            type="submit"
            disabled={triggering()}
            class="rounded-sm border hairline px-3 py-1.5 font-code text-xs cursor-pointer disabled:opacity-50"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          >
            {triggering() ? "Triggering…" : "Trigger Hook"}
          </button>
        </form>

        {jobs().length > 0 ? (
          <ul class="divide-y hairline border-t border-b hairline">
            {jobs()
              .slice(0, 6)
              .map((job) => (
                <li class="space-y-0.5 py-2.5">
                  <div class="flex items-baseline justify-between font-code text-xs">
                    <span>
                      #{String(job.id)} · {job.job_name}
                    </span>
                    <span style={{ color: "var(--accent)" }}>{job.status}</span>
                  </div>
                  {(job.log_tail || job.started_at) && (
                    <div class="truncate font-code text-[11px]" style={{ color: "var(--muted)" }}>
                      {job.started_at ? `${job.started_at} · ` : ""}
                      {job.log_tail}
                    </div>
                  )}
                </li>
              ))}
          </ul>
        ) : (
          <p class="border-t border-b hairline py-4 text-sm" style={{ color: "var(--muted)" }}>
            {offline()
              ? "Offline · start taku-backend to inspect job_runs."
              : "No webhook job runs recorded yet."}
          </p>
        )}
      </section>
    </div>
  );
}
