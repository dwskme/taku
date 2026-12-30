<script lang="ts">
  import { Clapperboard, ExternalLink, Loader2, Play } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import Textarea from "../components/ui/Textarea.svelte";
  import {
    type JobRun,
    type MediaAsset,
    createStoryboard,
    fetchJobs,
    fetchMedia,
    mediaFileUrl,
    slugifyTitle,
    triggerHook,
  } from "../lib/api";
  import { cn } from "../lib/cn";
  import { obsidianUrl } from "../lib/obsidian";

  function isImage(filename: string): boolean {
    return /\.(svg|png|jpe?g|webp|gif)$/i.test(filename);
  }
  function isVideo(filename: string): boolean {
    return /\.(mp4|webm|mov)$/i.test(filename);
  }
  function isAudio(filename: string): boolean {
    return /\.(wav|mp3|m4a|ogg)$/i.test(filename);
  }

  function jobStatusVariant(status: string): "ok" | "warn" | "danger" | "accent" {
    const s = status.toLowerCase();
    if (s.includes("ok") || s.includes("done") || s.includes("success") || s.includes("complete")) {
      return "ok";
    }
    if (s.includes("fail") || s.includes("err")) return "danger";
    if (s.includes("run") || s.includes("pend") || s.includes("queue")) return "warn";
    return "accent";
  }

  let project = $state("taku");
  let title = $state("Taku Beta 0.7 Walkthrough");
  let hook = $state("Plain Markdown vault, Blood backend, Svelte 5 editorial UI.");
  let stepsText = $state(
    "Toggle live Desk focus items and open Kiroku watchlist\nScan local repositories and preview a LinkedIn card in Studio\nRender a D2 diagram live and approve publish in the drawer",
  );
  let generating = $state(false);
  let activeBeat = $state(0);
  let storyPaths = $state<{ storyboard_path: string; tape_path: string } | null>(null);

  let assets = $state<MediaAsset[]>([]);
  let jobs = $state<JobRun[]>([]);
  let offline = $state(false);
  let hookName = $state("demo-render");
  let triggering = $state(false);

  async function loadMediaLab() {
    const [mediaRes, jobsRes] = await Promise.all([fetchMedia(), fetchJobs()]);
    offline = !mediaRes.ok && mediaRes.offline && !jobsRes.ok && jobsRes.offline;
    if (mediaRes.ok) assets = mediaRes.data;
    if (jobsRes.ok) jobs = jobsRes.data;
  }

  $effect(() => {
    void loadMediaLab();
  });

  const parsedSteps = $derived(
    stepsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean),
  );

  const beats = $derived([
    { time: "0:00–0:05", label: "Hook", copy: hook.trim() || "State the concrete problem." },
    {
      time: "0:05–0:35",
      label: "Core Flow",
      copy: parsedSteps[0] || "Walk through the live workflow.",
    },
    { time: "0:35–0:50", label: "Proof", copy: parsedSteps[1] || "Show real output or benchmark." },
    {
      time: "0:50–0:60",
      label: "CTA",
      copy: parsedSteps[2] || "Link repository and invite feedback.",
    },
  ]);

  async function handleStoryboard(e: SubmitEvent) {
    e.preventDefault();
    if (generating) return;
    generating = true;
    const res = await createStoryboard({
      project: slugifyTitle(project),
      title: title.trim() || "Product Demo",
      hook: hook.trim(),
      demo_steps: parsedSteps,
    });
    generating = false;

    if (res.ok) {
      storyPaths = res.data;
      toast.success("Generated storyboard and VHS .tape");
      await loadMediaLab();
      return;
    }
    storyPaths = null;
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Generation failed (${res.status})`);
  }

  async function handleTriggerHook(e: SubmitEvent) {
    e.preventDefault();
    const cleanName = slugifyTitle(hookName);
    if (triggering || !cleanName) return;
    triggering = true;
    const res = await triggerHook(cleanName);
    triggering = false;

    if (res.ok) {
      toast.success(`Triggered ${cleanName} (#${String(res.data.id)})`);
      await loadMediaLab();
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Hook failed (${res.status})`);
  }
</script>

<div class="space-y-10">
  <header class="space-y-1.5 border-b border-rule pb-6">
    <h1 class="font-editorial text-[28px] font-normal leading-[1.18] tracking-[-0.015em] text-ink">
      Offline Media Lab
    </h1>
    <p class="text-sm text-muted">
      Repeatable 45–60s product showcase videos on Apple Silicon using Cap, VHS, Kokoro-82M,
      Parakeet-MLX, and FFmpeg.
    </p>
  </header>

  <section class="space-y-5">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">4-beat storyboard timeline</h2>
      {#if storyPaths?.storyboard_path}
        <a
          href={obsidianUrl(storyPaths.storyboard_path)}
          class="inline-flex items-center gap-1.5 text-xs text-accent-ink hover:underline"
        >
          <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>Open storyboard in Obsidian</span>
        </a>
      {/if}
    </div>

    <div class="space-y-3">
      <div class="grid grid-cols-4 gap-3" aria-hidden="true">
        {#each beats as beat, idx (beat.time)}
          <div class="flex items-center gap-2">
            <div
              class={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-150",
                idx <= activeBeat ? "bg-accent" : "bg-rule",
              )}
            ></div>
          </div>
        {/each}
      </div>

      <div class="grid gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
        {#each beats as beat, idx (beat.time)}
          <button
            type="button"
            onclick={() => (activeBeat = idx)}
            aria-pressed={activeBeat === idx}
            class={cn(
              "flex cursor-pointer flex-col gap-2 rounded-[var(--radius-panel)] border p-4 text-left",
              "transition-[background-color,border-color,transform] duration-120 ease-out active:scale-[0.99]",
              activeBeat === idx
                ? "border-accent bg-surface shadow-[var(--shadow-panel)]"
                : "border-rule bg-surface/65 hover:border-rule-strong hover:bg-surface",
            )}
          >
            <div class="flex w-full items-baseline justify-between font-code text-[11px] tabular-nums">
              <span class={activeBeat === idx ? "font-medium text-accent-ink" : "text-muted"}>
                {beat.time}
              </span>
              <span class="text-muted">{beat.label}</span>
            </div>
            <p class="text-xs leading-relaxed text-ink-2">{beat.copy}</p>
          </button>
        {/each}
      </div>
    </div>

    <form onsubmit={(e) => void handleStoryboard(e)} class="space-y-3 pt-2">
      <div class="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        <Input
          type="text"
          surface="surface"
          bind:value={project}
          placeholder="project slug"
          aria-label="Project slug"
          class="font-code text-xs"
        />
        <Input
          type="text"
          surface="surface"
          bind:value={title}
          placeholder="Demo title"
          aria-label="Demo title"
        />
      </div>
      <Input
        type="text"
        surface="surface"
        bind:value={hook}
        placeholder="Opening 5s hook"
        aria-label="Opening hook"
      />
      <Textarea
        rows={3}
        surface="surface"
        bind:value={stepsText}
        placeholder="One demo beat per line..."
        aria-label="Demo steps"
        class="font-code text-xs"
      />
      <div class="flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" variant="accent" loading={generating}>
          {#if generating}
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
          {:else}
            <Clapperboard class="h-3.5 w-3.5" strokeWidth={1.75} />
          {/if}
          <span>{generating ? "Generating..." : "Generate Storyboard + .tape"}</span>
        </Button>
        {#if storyPaths}
          <span class="font-code text-xs text-muted">
            {storyPaths.storyboard_path}
          </span>
        {/if}
      </div>
    </form>
  </section>

  <section class="space-y-4 border-t border-rule pt-8">
    <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Vault Media Contact Sheet</h2>
    {#if assets.length > 0}
      <div class="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
        {#each assets as asset (asset.path)}
          <div class="flex flex-col gap-2.5">
            <div class="flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-[var(--radius-panel)] border border-rule bg-sunken p-2">
              {#if isImage(asset.filename)}
                <img
                  src={mediaFileUrl(asset.project, asset.filename)}
                  alt={asset.filename}
                  class="h-full w-full object-contain"
                />
              {:else if isVideo(asset.filename)}
                <video
                  controls
                  src={mediaFileUrl(asset.project, asset.filename)}
                  class="h-full w-full rounded-[4px]"
                >
                  <track kind="captions" />
                </video>
              {:else if isAudio(asset.filename)}
                <audio controls src={mediaFileUrl(asset.project, asset.filename)} class="w-full px-2">
                  <track kind="captions" />
                </audio>
              {:else}
                <span class="font-code text-xs text-muted">{asset.kind}</span>
              {/if}
            </div>
            <div class="flex items-baseline justify-between gap-2 px-0.5">
              <span class="truncate font-code text-xs text-ink">{asset.filename}</span>
              <Badge variant="muted">{asset.kind}</Badge>
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-4">
        <p class="text-sm text-muted">
          {offline
            ? "Start taku-backend to browse vault media assets."
            : "No media assets in ~/StudioVault/media yet."}
        </p>
        <Button variant="ghost" size="sm" onclick={() => void loadMediaLab()}>
          <span>Refresh</span>
        </Button>
      </div>
    {/if}
  </section>

  <section class="space-y-4 border-t border-rule pt-8">
    <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Automation and webhooks</h2>

    <form onsubmit={(e) => void handleTriggerHook(e)} class="flex max-w-md items-center gap-2">
      <Input
        type="text"
        surface="surface"
        bind:value={hookName}
        placeholder="webhook name"
        aria-label="Webhook name"
        class="flex-1 font-code text-xs"
      />
      <Button type="submit" variant="default" loading={triggering}>
        {#if triggering}
          <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {:else}
          <Play class="h-3.5 w-3.5" strokeWidth={1.75} />
        {/if}
        <span>{triggering ? "Triggering..." : "Trigger Hook"}</span>
      </Button>
    </form>

    {#if jobs.length > 0}
      <ul class="divide-y divide-rule border-t border-b border-rule">
        {#each jobs.slice(0, 6) as job (job.id)}
          <li class="space-y-1 px-1.5 py-3.5 transition-colors duration-100 hover:bg-surface/65">
            <div class="flex items-baseline justify-between font-code text-xs">
              <span class="text-ink tabular-nums">#{String(job.id)} {job.job_name}</span>
              <Badge variant={jobStatusVariant(job.status)}>{job.status}</Badge>
            </div>
            {#if job.log_tail || job.started_at}
              <div class="flex items-center gap-3 truncate font-code text-[11px] text-muted">
                {#if job.started_at}
                  <span class="tabular-nums">{job.started_at}</span>
                {/if}
                {#if job.log_tail}
                  <span class="truncate">{job.log_tail}</span>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-4">
        <p class="text-sm text-muted">
          {offline
            ? "Start taku-backend to inspect webhook job runs."
            : "No webhook job runs recorded yet."}
        </p>
      </div>
    {/if}
  </section>
</div>
