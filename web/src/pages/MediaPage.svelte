<script lang="ts">
  import { ArrowUpRight, Clapperboard, Play } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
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
  <header class="space-y-2 border-b hairline pb-6">
    <div class="text-xs text-[var(--muted)]">Offline Media Lab</div>
    <h1 class="font-editorial text-3xl font-normal">
      Repeatable 45–60s product showcase videos.
    </h1>
    <p class="text-sm text-[var(--muted)]">
      Offline Apple Silicon pipeline using Cap, VHS, Kokoro-82M, Parakeet-MLX, and FFmpeg.
    </p>
  </header>

  <section class="space-y-4">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium text-[var(--ink)]">4-beat storyboard timeline</h2>
      {#if storyPaths?.storyboard_path}
        <a
          href={obsidianUrl(storyPaths.storyboard_path)}
          class="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
        >
          <span>Open storyboard in Obsidian</span>
          <ArrowUpRight class="h-3.5 w-3.5" />
        </a>
      {/if}
    </div>

    <div class="grid gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
      {#each beats as beat, idx (beat.time)}
        <button
          type="button"
          onclick={() => (activeBeat = idx)}
          class="flex flex-col gap-1.5 rounded-sm border p-3.5 text-left transition-colors cursor-pointer"
          style:background="var(--surface)"
          style:border-color={activeBeat === idx ? "var(--accent)" : "var(--rule)"}
        >
          <div class="flex w-full items-baseline justify-between font-code text-[11px]">
            <span class="text-[var(--accent)]">{beat.time}</span>
            <span class="text-[var(--muted)]">{beat.label}</span>
          </div>
          <p class="text-xs leading-relaxed">{beat.copy}</p>
        </button>
      {/each}
    </div>

    <form onsubmit={(e) => void handleStoryboard(e)} class="space-y-3 pt-2">
      <div class="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
        <input
          type="text"
          bind:value={project}
          placeholder="project slug"
          aria-label="Project slug"
          class="rounded-sm border hairline px-3 py-1.5 font-code text-xs focus:outline-none"
          style="background: var(--surface); color: var(--ink);"
        />
        <input
          type="text"
          bind:value={title}
          placeholder="Demo title"
          aria-label="Demo title"
          class="rounded-sm border hairline px-3 py-1.5 text-sm focus:outline-none"
          style="background: var(--surface); color: var(--ink);"
        />
      </div>
      <input
        type="text"
        bind:value={hook}
        placeholder="Opening 5s hook"
        aria-label="Opening hook"
        class="w-full rounded-sm border hairline px-3 py-1.5 text-sm focus:outline-none"
        style="background: var(--surface); color: var(--ink);"
      />
      <textarea
        rows={3}
        bind:value={stepsText}
        placeholder="One demo beat per line..."
        aria-label="Demo steps"
        class="w-full rounded-sm border hairline px-3 py-2 font-code text-xs leading-relaxed focus:outline-none"
        style="background: var(--surface); color: var(--ink);"
      ></textarea>
      <div class="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={generating}>
          <Clapperboard class="h-3.5 w-3.5" />
          <span>{generating ? "Generating..." : "Generate Storyboard + .tape"}</span>
        </Button>
        {#if storyPaths}
          <span class="font-code text-xs text-[var(--muted)]">
            {storyPaths.storyboard_path}
          </span>
        {/if}
      </div>
    </form>
  </section>

  <section class="space-y-4 border-t hairline pt-8">
    <h2 class="text-sm font-medium text-[var(--ink)]">Vault Media Assets</h2>
    {#if assets.length > 0}
      <div class="grid gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(3,minmax(0,1fr))]">
        {#each assets as asset (asset.path)}
          <div
            class="flex flex-col gap-2.5 rounded-sm border hairline p-3.5"
            style="background: var(--surface);"
          >
            {#if isImage(asset.filename)}
              <img
                src={mediaFileUrl(asset.project, asset.filename)}
                alt={asset.filename}
                class="h-32 w-full object-contain"
              />
            {:else if isVideo(asset.filename)}
              <video
                controls
                src={mediaFileUrl(asset.project, asset.filename)}
                class="h-32 w-full rounded-sm"
              >
                <track kind="captions" />
              </video>
            {:else if isAudio(asset.filename)}
              <audio controls src={mediaFileUrl(asset.project, asset.filename)} class="w-full">
                <track kind="captions" />
              </audio>
            {/if}
            <div class="flex items-baseline justify-between gap-2">
              <span class="truncate font-code text-xs">{asset.filename}</span>
              <Badge variant="muted">{asset.kind}</Badge>
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <p class="border-t border-b hairline py-4 text-sm text-[var(--muted)]">
        {offline
          ? "Start taku-backend to browse vault media assets."
          : "No media assets in ~/StudioVault/media yet."}
      </p>
    {/if}
  </section>

  <section class="space-y-4 border-t hairline pt-8">
    <h2 class="text-sm font-medium text-[var(--ink)]">Automation and webhooks</h2>

    <form onsubmit={(e) => void handleTriggerHook(e)} class="flex max-w-md gap-2">
      <input
        type="text"
        bind:value={hookName}
        placeholder="webhook name"
        aria-label="Webhook name"
        class="flex-1 rounded-sm border hairline px-3 py-1.5 font-code text-xs focus:outline-none"
        style="background: var(--surface); color: var(--ink);"
      />
      <Button type="submit" disabled={triggering}>
        <Play class="h-3.5 w-3.5" />
        <span>{triggering ? "Triggering..." : "Trigger Hook"}</span>
      </Button>
    </form>

    {#if jobs.length > 0}
      <ul class="divide-y hairline border-t border-b hairline">
        {#each jobs.slice(0, 6) as job (job.id)}
          <li class="space-y-1 py-3">
            <div class="flex items-baseline justify-between font-code text-xs">
              <span>#{String(job.id)} {job.job_name}</span>
              <Badge variant="accent">{job.status}</Badge>
            </div>
            {#if job.log_tail || job.started_at}
              <div class="flex items-center gap-3 truncate font-code text-[11px] text-[var(--muted)]">
                {#if job.started_at}
                  <span>{job.started_at}</span>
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
      <p class="border-t border-b hairline py-4 text-sm text-[var(--muted)]">
        {offline
          ? "Start taku-backend to inspect webhook job runs."
          : "No webhook job runs recorded yet."}
      </p>
    {/if}
  </section>
</div>
