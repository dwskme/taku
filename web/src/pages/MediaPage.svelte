<script lang="ts">
  import {
    ArrowDown,
    ArrowUp,
    Clapperboard,
    ExternalLink,
    Loader2,
    Play,
    Plus,
    Trash2,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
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

  interface StoryBeat {
    id: string;
    time: string;
    label: string;
    copy: string;
  }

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
  let title = $state("Taku Studio Walkthrough");
  let beats = $state<StoryBeat[]>([
    {
      id: "beat-1",
      time: "0:00–0:05",
      label: "Hook",
      copy: "Plain Markdown vault, Bun + MCP backend, 6-theme Svelte 5 studio.",
    },
    {
      id: "beat-2",
      time: "0:05–0:25",
      label: "Core Flow",
      copy: "Toggle Desk focus, open Project Workspace README, and drag Kanban tasks.",
    },
    {
      id: "beat-3",
      time: "0:25–0:45",
      label: "Proof",
      copy: "Export an SVG social card in Visual Lab and preview a LinkedIn post in Studio.",
    },
    {
      id: "beat-4",
      time: "0:45–0:60",
      label: "CTA",
      copy: "Clone dwskme/taku locally — zero cloud lock-in.",
    },
  ]);

  let activeBeat = $state(0);
  let generating = $state(false);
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

  function addBeat() {
    const idx = beats.length + 1;
    beats = [
      ...beats,
      {
        id: `beat-${Date.now()}`,
        time: `0:${String(Math.min(55, (idx - 1) * 10)).padStart(2, "0")}`,
        label: `Beat ${idx}`,
        copy: "Describe what happens on screen...",
      },
    ];
    activeBeat = beats.length - 1;
  }

  function removeBeat(index: number) {
    if (beats.length <= 1) return;
    beats = beats.filter((_, i) => i !== index);
    activeBeat = Math.min(activeBeat, beats.length - 1);
  }

  function moveBeat(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= beats.length) return;
    const copy = [...beats];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    beats = copy;
    activeBeat = target;
  }

  async function handleStoryboard(e: SubmitEvent) {
    e.preventDefault();
    if (generating) return;
    generating = true;
    const hook = beats[0]?.copy.trim() || title.trim();
    const demoSteps = beats
      .slice(1)
      .map((b) => `[${b.time} ${b.label}] ${b.copy.trim()}`)
      .filter(Boolean);

    const res = await createStoryboard({
      project: slugifyTitle(project),
      title: title.trim() || "Product Demo",
      hook,
      demo_steps: demoSteps.length > 0 ? demoSteps : [hook],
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
    <h1 class="font-editorial text-[28px] font-medium leading-[1.16] tracking-[-0.02em] text-ink">
      Offline Media Lab
    </h1>
    <p class="text-sm text-muted">
      Flexible product showcase storyboards, VHS terminal tapes, and local media contact sheet.
    </p>
  </header>

  <section class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-baseline gap-2.5">
        <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Storyboard timeline</h2>
        <span class="font-code text-xs text-muted tabular-nums">{beats.length} beats</span>
      </div>
      <div class="flex items-center gap-2">
        {#if storyPaths?.storyboard_path}
          <a
            href={obsidianUrl(storyPaths.storyboard_path)}
            class="inline-flex items-center gap-1.5 text-xs text-accent-ink hover:underline"
          >
            <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
            <span>Open storyboard</span>
          </a>
        {/if}
        <Button variant="default" size="sm" onclick={addBeat}>
          <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Add Beat</span>
        </Button>
      </div>
    </div>

    <div class="grid gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
      {#each beats as beat, idx (beat.id)}
        <div
          class={cn(
            "flex flex-col gap-2 rounded-[var(--radius-panel)] border p-3.5 transition-[background-color,border-color] duration-110",
            activeBeat === idx
              ? "border-accent bg-surface shadow-[var(--shadow-panel)]"
              : "border-rule bg-surface/70 hover:border-rule-strong",
          )}
        >
          <div class="flex items-center justify-between gap-1">
            <button
              type="button"
              onclick={() => (activeBeat = idx)}
              class="cursor-pointer font-code text-[11px] font-medium text-accent-ink tabular-nums"
            >
              #{idx + 1} {beat.time}
            </button>
            <div class="flex items-center gap-0.5">
              <button
                type="button"
                onclick={() => moveBeat(idx, -1)}
                disabled={idx === 0}
                aria-label="Move beat earlier"
                class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
              >
                <ArrowUp class="h-3 w-3" strokeWidth={1.85} />
              </button>
              <button
                type="button"
                onclick={() => moveBeat(idx, 1)}
                disabled={idx === beats.length - 1}
                aria-label="Move beat later"
                class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
              >
                <ArrowDown class="h-3 w-3" strokeWidth={1.85} />
              </button>
              <button
                type="button"
                onclick={() => removeBeat(idx)}
                disabled={beats.length <= 1}
                aria-label="Remove beat"
                class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-danger-soft hover:text-danger disabled:opacity-30"
              >
                <Trash2 class="h-3 w-3" strokeWidth={1.85} />
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-1.5">
            <Input
              surface="sunken"
              bind:value={beat.time}
              aria-label={`Beat ${idx + 1} timestamp`}
              class="h-7 px-2 font-code text-[11px]"
            />
            <Input
              surface="sunken"
              bind:value={beat.label}
              aria-label={`Beat ${idx + 1} label`}
              class="h-7 px-2 text-xs"
            />
          </div>
          <textarea
            rows={2}
            bind:value={beat.copy}
            onfocus={() => (activeBeat = idx)}
            aria-label={`Beat ${idx + 1} script`}
            class="w-full rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 py-1.5 text-xs leading-relaxed text-ink-2 placeholder:text-muted/75"
          ></textarea>
        </div>
      {/each}
    </div>

    <form onsubmit={(e) => void handleStoryboard(e)} class="flex flex-wrap items-center gap-3 pt-1">
      <Input
        type="text"
        surface="surface"
        bind:value={project}
        placeholder="project slug"
        aria-label="Project slug"
        class="w-40 font-code text-xs"
      />
      <Input
        type="text"
        surface="surface"
        bind:value={title}
        placeholder="Demo title"
        aria-label="Demo title"
        class="min-w-[220px] flex-1"
      />
      <Button type="submit" variant="accent" loading={generating}>
        {#if generating}
          <Loader2 class="h-3.5 w-3.5 animate-spin" />
        {:else}
          <Clapperboard class="h-3.5 w-3.5" strokeWidth={1.85} />
        {/if}
        <span>{generating ? "Generating..." : "Generate Storyboard + .tape"}</span>
      </Button>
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
          <Play class="h-3.5 w-3.5" strokeWidth={1.85} />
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
