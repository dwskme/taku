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
  renderVisual,
  slugifyTitle,
  triggerHook,
} from "../lib/api";

const VISUAL_TOOLS: ReadonlyArray<VisualTool> = ["d2", "typst", "freeze", "takumi"];

const FALLBACK_TOOLS = ["takumi", "typst", "d2", "freeze", "qmd"];

const STARTER_D2 = `vault: ~/StudioVault (Markdown + YAML)
engine: Taku Blood API (127.0.0.1:4177)
ui: Solid 2.0 Atelier

ui -> engine: HTTP /api
engine -> vault: Read / Write + FTS5`;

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

  const [decisions, setDecisions] = createSignal<DecisionRecord[]>([]);
  const [decTitle, setDecTitle] = createSignal("");
  const [decProject, setDecProject] = createSignal("taku");
  const [decChosen, setDecChosen] = createSignal("");
  const [decBody, setDecBody] = createSignal("");
  const [savingDec, setSavingDec] = createSignal(false);
  const [decNote, setDecNote] = createSignal("");

  const loadVisual = async () => {
    const [toolsRes, decRes] = await Promise.all([fetchToolsStatus(), fetchDecisions()]);
    if (toolsRes.ok) {
      setTools(toolsRes.data);
      setToolsOffline(false);
    } else if (toolsRes.offline) {
      setToolsOffline(true);
    }
    if (decRes.ok) {
      setDecisions(decRes.data);
    }
  };

  createEffect(
    () => true,
    () => {
      void loadVisual();
    },
  );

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
      setDecNote(`Logged ${res.data.path || res.data.slug}`);
      await loadVisual();
      return;
    }
    if (res.offline) {
      setDecNote("Offline · start taku-backend to write decisions/ notes.");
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
          Powered by lightweight native CLIs — zero Chromium overhead.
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
        <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          Diagram &amp; Card Workbench
        </h2>
        <form onSubmit={(e) => void handleRender(e)} class="space-y-4">
          <div class="flex flex-wrap items-center gap-3">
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
              placeholder="project slug"
              aria-label="Project slug"
              class="w-36 rounded-sm border hairline px-2.5 py-1.5 font-code text-xs focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />
            <input
              type="text"
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
              placeholder="asset name"
              aria-label="Asset name"
              class="w-44 rounded-sm border hairline px-2.5 py-1.5 font-code text-xs focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />
            <button
              type="submit"
              disabled={rendering()}
              class="rounded-sm border hairline px-3.5 py-1.5 font-code text-xs cursor-pointer disabled:opacity-50"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            >
              {rendering() ? "Rendering…" : "Render / Save Source"}
            </button>
          </div>

          <textarea
            rows={7}
            value={source()}
            onInput={(e) => setSource(e.currentTarget.value)}
            aria-label="Visual source"
            class="w-full rounded-sm border hairline p-3.5 font-code text-xs leading-relaxed focus:outline-none"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          />
        </form>

        {(renderNote() || renderResult()) && (
          <div
            class="rounded-sm border hairline px-4 py-3 font-code text-xs space-y-1"
            style={{ background: "var(--surface)", color: "var(--muted)" }}
          >
            <div>{renderNote()}</div>
            {renderResult()?.source_path && <div>source: {renderResult()?.source_path}</div>}
            {renderResult()?.output_path && (
              <div style={{ color: "var(--ink)" }}>output: {renderResult()?.output_path}</div>
            )}
          </div>
        )}
      </section>

      <section class="grid gap-8 border-t hairline pt-8 lg:grid-cols-2">
        <div class="space-y-4">
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Design Decisions (`decisions/`)
          </h2>
          {decisions().length > 0 ? (
            <ul class="divide-y hairline border-t border-b hairline">
              {decisions().map((d) => (
                <li class="space-y-1 py-3.5">
                  <div class="flex flex-wrap items-baseline justify-between gap-2">
                    <span class="font-editorial text-lg">{d.title || d.slug}</span>
                    <span class="font-code text-[11px]" style={{ color: "var(--muted)" }}>
                      {d.project} · {d.date || d.status}
                    </span>
                  </div>
                  {d.chosen && (
                    <div class="font-code text-xs" style={{ color: "var(--accent)" }}>
                      chosen: {d.chosen}
                    </div>
                  )}
                  {d.body && (
                    <p class="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                      {d.body}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p class="border-t border-b hairline py-4 text-sm" style={{ color: "var(--muted)" }}>
              {toolsOffline()
                ? "Offline · start taku-backend to load decisions/ notes."
                : "No design decisions logged yet."}
            </p>
          )}
        </div>

        <form onSubmit={(e) => void handleLogDecision(e)} class="space-y-3">
          <div class="flex items-baseline justify-between">
            <h2
              class="font-code text-xs uppercase tracking-widest"
              style={{ color: "var(--muted)" }}
            >
              Log Decision
            </h2>
            {decNote() && (
              <span class="font-code text-[11px]" style={{ color: "var(--accent)" }}>
                {decNote()}
              </span>
            )}
          </div>
          <input
            type="text"
            required
            value={decTitle()}
            onInput={(e) => setDecTitle(e.currentTarget.value)}
            placeholder="Decision title (e.g. Use D2 for architecture diagrams)"
            class="w-full rounded-sm border hairline px-3 py-2 text-sm focus:outline-none"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          />
          <div class="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={decProject()}
              onInput={(e) => setDecProject(e.currentTarget.value)}
              placeholder="Project slug"
              class="rounded-sm border hairline px-3 py-2 font-code text-xs focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />
            <input
              type="text"
              value={decChosen()}
              onInput={(e) => setDecChosen(e.currentTarget.value)}
              placeholder="Chosen option"
              class="rounded-sm border hairline px-3 py-2 font-code text-xs focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />
          </div>
          <textarea
            rows={3}
            value={decBody()}
            onInput={(e) => setDecBody(e.currentTarget.value)}
            placeholder="Context, trade-offs, and honest limits…"
            class="w-full rounded-sm border hairline px-3 py-2 text-sm focus:outline-none"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          />
          <button
            type="submit"
            disabled={savingDec()}
            class="rounded-sm border hairline px-3.5 py-1.5 font-code text-xs cursor-pointer disabled:opacity-50"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          >
            {savingDec() ? "Saving…" : "Log Decision"}
          </button>
        </form>
      </section>
    </div>
  );
}

export function MediaPage() {
  const [project, setProject] = createSignal("taku");
  const [title, setTitle] = createSignal("Taku Beta 0.5 Walkthrough");
  const [hook, setHook] = createSignal("Plain Markdown vault, Blood backend, zero cloud lock-in.");
  const [stepsText, setStepsText] = createSignal(
    "Open Desk and review max-3 focus\nRun Project Radar shallow scan\nDraft post in Studio and queue publish approval",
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

  const handleStoryboard = async (e: Event) => {
    e.preventDefault();
    if (generating()) return;
    setGenerating(true);
    setStoryNote("");
    const demo_steps = stepsText()
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await createStoryboard({
      project: slugifyTitle(project()),
      title: title().trim() || "Product Demo",
      hook: hook().trim(),
      demo_steps,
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
        <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          Storyboard &amp; VHS .tape Generator
        </h2>
        <form onSubmit={(e) => void handleStoryboard(e)} class="space-y-3">
          <div class="grid gap-3 sm:grid-cols-[160px_1fr]">
            <input
              type="text"
              value={project()}
              onInput={(e) => setProject(e.currentTarget.value)}
              placeholder="project slug"
              aria-label="Project slug"
              class="rounded-sm border hairline px-3 py-2 font-code text-xs focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />
            <input
              type="text"
              value={title()}
              onInput={(e) => setTitle(e.currentTarget.value)}
              placeholder="Demo title"
              aria-label="Demo title"
              class="rounded-sm border hairline px-3 py-2 text-sm focus:outline-none"
              style={{ background: "var(--surface)", color: "var(--ink)" }}
            />
          </div>
          <input
            type="text"
            value={hook()}
            onInput={(e) => setHook(e.currentTarget.value)}
            placeholder="Opening 5s hook"
            aria-label="Opening hook"
            class="w-full rounded-sm border hairline px-3 py-2 text-sm focus:outline-none"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          />
          <textarea
            rows={4}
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

      <div class="grid gap-10 border-t hairline pt-8 md:grid-cols-2">
        <section class="space-y-3">
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Vault Media Assets (`media/`)
          </h2>
          {assets().length > 0 ? (
            <ul class="divide-y hairline border-t border-b hairline text-sm">
              {assets().map((asset) => (
                <li class="flex items-baseline justify-between gap-3 py-3">
                  <div class="min-w-0">
                    <div class="truncate font-code text-xs">{asset.filename}</div>
                    <div class="truncate font-code text-[11px]" style={{ color: "var(--muted)" }}>
                      {asset.path}
                    </div>
                  </div>
                  <span class="shrink-0 font-code text-[11px]" style={{ color: "var(--muted)" }}>
                    {asset.project} · {asset.kind}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p class="border-t border-b hairline py-4 text-sm" style={{ color: "var(--muted)" }}>
              {offline()
                ? "Offline · start taku-backend to list vault media/ assets."
                : "No media assets in ~/StudioVault/media/ yet."}
            </p>
          )}
        </section>

        <section class="space-y-4">
          <div class="flex items-baseline justify-between">
            <h2
              class="font-code text-xs uppercase tracking-widest"
              style={{ color: "var(--muted)" }}
            >
              Automation &amp; Webhooks (Dagu / n8n)
            </h2>
            {hookNote() && (
              <span class="font-code text-[11px]" style={{ color: "var(--accent)" }}>
                {hookNote()}
              </span>
            )}
          </div>

          <form onSubmit={(e) => void handleTriggerHook(e)} class="flex gap-2">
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
    </div>
  );
}
