<script lang="ts">
  import { Tabs } from "bits-ui";
  import {
    ArrowDown,
    ArrowUp,
    AudioLines,
    Clapperboard,
    Download,
    ExternalLink,
    Eye,
    Loader2,
    Mic,
    MicOff,
    Pencil,
    Play,
    Plus,
    Trash2,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import FileViewerModal from "../components/ui/FileViewerModal.svelte";
  import Input from "../components/ui/Input.svelte";
  import {
    type JobRun,
    type MediaAsset,
    type MediaRenderResult,
    type ToolStatus,
    type VideoStylePreset,
    createStoryboard,
    deleteMediaFile,
    fetchJobs,
    fetchMedia,
    fetchMediaFileText,
    fetchMediaStyles,
    fetchToolsStatus,
    generateVoiceoverScript,
    mediaFileUrl,
    renameMediaFile,
    renderMediaAsset,
    slugifyTitle,
    triggerHook,
  } from "../lib/api";
  import { cn } from "../lib/cn";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";

  interface StoryBeat {
    id: string;
    time: string;
    label: string;
    copy: string;
    cmd: string;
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

  let project = $state(app.activeProject || "taku");
  let title = $state("Taku Studio Walkthrough");
  let mediaMode = $state<"gif" | "video">("video");

  $effect(() => {
    if (app.activeProject) project = app.activeProject;
  });
  let beats = $state<StoryBeat[]>([
    {
      id: "beat-1",
      time: "0:00–0:05",
      label: "Hook",
      copy: "Plain Markdown vault, Bun + MCP backend, 2-theme Svelte 5 studio.",
      cmd: "",
    },
    {
      id: "beat-2",
      time: "0:05–0:25",
      label: "Core Flow",
      copy: "Toggle Desk focus, open Project Workspace README, and drag Kanban tasks.",
      cmd: "",
    },
    {
      id: "beat-3",
      time: "0:25–0:45",
      label: "Proof",
      copy: "Export an SVG social card in Visual Lab and preview a LinkedIn post in Studio.",
      cmd: "",
    },
    {
      id: "beat-4",
      time: "0:45–0:60",
      label: "CTA",
      copy: "Clone locally — zero cloud lock-in.",
      cmd: "",
    },
  ]);

  let activeTab = $state("storyboard");
  let activeBeat = $state(0);
  let draggingBeatIdx = $state<number | null>(null);
  let generating = $state(false);
  let storyPaths = $state<{ storyboard_path: string; tape_path: string } | null>(null);
  let mediaStyles = $state<VideoStylePreset[]>([]);
  let voiceoverScript = $state<{ markdown: string; estimated_sec: number; word_count: number } | null>(null);
  let generatingVo = $state(false);

  $effect(() => {
    void fetchMediaStyles().then((res) => {
      if (res.ok) mediaStyles = res.data;
    });
  });

  function applyMediaStyle(style: VideoStylePreset) {
    beats = style.beats.map((b, i) => ({
      id: `beat-${Date.now()}-${i}`,
      time: b.time,
      label: b.label,
      copy: b.copy,
      cmd: "cmd" in b && typeof (b as { cmd?: unknown }).cmd === "string" ? ((b as { cmd?: string }).cmd ?? "") : "",
    }));
    activeBeat = 0;
    persistBeats();
    toast.success(`Loaded "${style.name}" beats`);
  }

  async function handleVoiceoverScript() {
    generatingVo = true;
    const res = await generateVoiceoverScript({ title, beats });
    generatingVo = false;
    if (res.ok) {
      voiceoverScript = res.data;
      toast.success(`Voiceover script ready (~${res.data.estimated_sec}s)`);
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  function beatsStorageKey(): string {
    return `taku-media-beats:${slugifyTitle(project || "default")}`;
  }

  function persistBeats() {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(beatsStorageKey(), JSON.stringify(beats));
    } catch {}
  }

  $effect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(beatsStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw) as Array<Partial<StoryBeat>>;
        if (Array.isArray(parsed) && parsed.length > 0) {
          beats = parsed.map((b, i) => ({
            id: typeof b.id === "string" ? b.id : `beat-${i + 1}`,
            time: typeof b.time === "string" ? b.time : "",
            label: typeof b.label === "string" ? b.label : `Beat ${i + 1}`,
            copy: typeof b.copy === "string" ? b.copy : "",
            cmd: typeof b.cmd === "string" ? b.cmd : "",
          }));
        }
      }
    } catch {}
  });

  let assets = $state<MediaAsset[]>([]);
  let jobs = $state<JobRun[]>([]);
  let tools = $state<ToolStatus[]>([]);
  let offline = $state(false);
  let renderingTool = $state<"vhs" | "ffmpeg" | null>(null);
  let renderOutput = $state<MediaRenderResult | null>(null);
  let vhsInputFile = $state("demo.tape");
  let vhsOutputFile = $state("demo.gif");
  let ffmpegInputFile = $state("demo.mp4");
  let ffmpegOutputFile = $state("demo-out.mp4");
  const vhsTool = $derived(tools.find((t) => t.name.toLowerCase() === "vhs"));
  const ffmpegTool = $derived(tools.find((t) => t.name.toLowerCase() === "ffmpeg"));
  let mediaProjectFilter = $state("");
  let confirmDeleteAssetPath = $state<string | null>(null);
  let viewerOpen = $state(false);
  let viewerTitle = $state("");
  let viewerContent = $state("");
  let viewerLoading = $state(false);
  let viewerAsset = $state<MediaAsset | null>(null);
  let viewerMediaUrl = $state("");
  let viewerMediaKind = $state<"image" | "video" | "audio" | "text">("text");
  let inlineRenamePath = $state<string | null>(null);
  let inlineRenameDraft = $state("");

  const mediaProjects = $derived([...new Set(assets.map((a) => a.project))].sort());
  const filteredAssets = $derived(
    mediaProjectFilter ? assets.filter((a) => a.project === mediaProjectFilter) : assets,
  );

  function assetViewerKind(filename: string): "image" | "video" | "audio" | "text" {
    if (isImage(filename)) return "image";
    if (isVideo(filename)) return "video";
    if (isAudio(filename)) return "audio";
    return "text";
  }

  async function openAssetViewer(asset: MediaAsset) {
    const kind = assetViewerKind(asset.filename);
    viewerAsset = asset;
    viewerTitle = `${asset.project}/${asset.filename}`;
    viewerMediaKind = kind;
    viewerMediaUrl = mediaFileUrl(asset.project, asset.filename);
    viewerContent = "";
    viewerOpen = true;
    if (kind !== "text") {
      viewerLoading = false;
      return;
    }
    viewerLoading = true;
    const res = await fetchMediaFileText(asset.project, asset.filename);
    viewerLoading = false;
    if (res.ok) {
      viewerContent = res.data;
    } else if (res.offline) {
      viewerContent = "Backend offline.";
    } else {
      viewerContent = `Failed to load file (${res.status}): ${res.error}`;
    }
  }

  async function handleRenameAsset(asset: MediaAsset, newFilename: string): Promise<boolean> {
    const clean = newFilename.trim();
    if (!clean || clean === asset.filename) {
      inlineRenamePath = null;
      return true;
    }
    const res = await renameMediaFile(asset.project, asset.filename, clean);
    if (res.ok) {
      const updated: MediaAsset = {
        ...asset,
        filename: res.data.filename,
        path: res.data.path,
      };
      assets = assets.map((a) => (a.path === asset.path ? updated : a));
      if (viewerAsset?.path === asset.path) {
        viewerAsset = updated;
        viewerTitle = `${updated.project}/${updated.filename}`;
        viewerMediaUrl = mediaFileUrl(updated.project, updated.filename);
        viewerMediaKind = assetViewerKind(updated.filename);
      }
      inlineRenamePath = null;
      toast.success(`Renamed to ${res.data.filename}`);
      return true;
    }
    toast.error(res.offline ? "Backend offline" : res.error || "Rename failed");
    return false;
  }

  async function confirmRemoveAsset(asset: MediaAsset) {
    const res = await deleteMediaFile(asset.project, asset.filename);
    confirmDeleteAssetPath = null;
    if (res.ok) {
      assets = assets.filter((a) => a.path !== asset.path);
      if (viewerAsset?.path === asset.path) {
        viewerAsset = null;
        viewerOpen = false;
      }
      toast.success(`Deleted ${asset.project}/${asset.filename}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Delete failed (${res.status})`);
    }
  }
  let hookName = $state("demo-render");
  let triggering = $state(false);

  // Voice Dictation for storyboard beats (Web Speech API / Apple Dictation)
  let listeningBeat = $state<number | null>(null);
  let speechSupported = $state(false);
  let speechRef: { stop: () => void } | null = null;

  // Client-side Audio Waveform Visualizer (Web Audio API)
  let waveCanvas: HTMLCanvasElement | undefined = $state();
  let waveFileName = $state("");

  $effect(() => {
    if (typeof window !== "undefined") {
      const w = window as unknown as Record<string, unknown>;
      speechSupported = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    }
  });

  function toggleBeatVoice(index: number) {
    if (listeningBeat !== null && speechRef) {
      speechRef.stop();
      listeningBeat = null;
      return;
    }
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechCtor) {
      toast.info("Voice dictation unavailable in this browser.");
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        beats = beats.map((b, i) =>
          i === index ? { ...b, copy: b.copy ? `${b.copy} ${transcript}` : transcript } : b,
        );
      }
    };
    rec.onerror = () => {
      listeningBeat = null;
    };
    rec.onend = () => {
      listeningBeat = null;
      speechRef = null;
    };
    speechRef = rec;
    listeningBeat = index;
    rec.start();
  }

  async function renderAudioWaveform(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !waveCanvas) return;
    waveFileName = file.name;
    try {
      const arrayBuf = await file.arrayBuffer();
      const ctx = new AudioContext();
      const audioBuf = await ctx.decodeAudioData(arrayBuf);
      const data = audioBuf.getChannelData(0);
      const c2d = waveCanvas.getContext("2d");
      if (!c2d) return;
      const cs = getComputedStyle(document.documentElement);
      const accent = cs.getPropertyValue("--accent").trim() || "#6c96f0";
      c2d.clearRect(0, 0, waveCanvas.width, waveCanvas.height);
      const bars = 96;
      const blockSize = Math.max(1, Math.floor(data.length / bars));
      const barW = waveCanvas.width / bars;
      c2d.fillStyle = accent;
      for (let i = 0; i < bars; i++) {
        let sum = 0;
        for (let j = 0; j < blockSize; j++) sum += Math.abs(data[i * blockSize + j] || 0);
        const amp = Math.min(1, (sum / blockSize) * 2.5);
        const h = Math.max(4, amp * (waveCanvas.height - 12));
        c2d.fillRect(i * barW + 1, (waveCanvas.height - h) / 2, Math.max(2, barW - 2), h);
      }
      await ctx.close();
      toast.success(`Rendered waveform for ${file.name}`);
    } catch {
      toast.error("Could not decode audio file");
    }
  }

  async function loadMediaLab() {
    const [mediaRes, jobsRes, toolsRes] = await Promise.all([
      fetchMedia(),
      fetchJobs(),
      fetchToolsStatus(),
    ]);
    offline = !mediaRes.ok && mediaRes.offline && !jobsRes.ok && jobsRes.offline;
    if (mediaRes.ok) assets = mediaRes.data;
    if (jobsRes.ok) jobs = jobsRes.data;
    if (toolsRes.ok) tools = toolsRes.data;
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
        cmd: "",
      },
    ];
    activeBeat = beats.length - 1;
    persistBeats();
  }

  function removeBeat(index: number) {
    if (beats.length <= 1) return;
    beats = beats.filter((_, i) => i !== index);
    activeBeat = Math.min(activeBeat, beats.length - 1);
    persistBeats();
  }

  function moveBeat(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= beats.length) return;
    const copy = [...beats];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    beats = copy;
    activeBeat = target;
    persistBeats();
  }

  function dropBeat(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= beats.length || toIdx >= beats.length) {
      return;
    }
    const copy = [...beats];
    const [item] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, item);
    beats = copy;
    activeBeat = toIdx;
    persistBeats();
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
      mode: mediaMode,
      beats: beats.map((b) => ({
        time: b.time.trim(),
        label: b.label.trim(),
        copy: b.copy.trim(),
        cmd: b.cmd?.trim() || undefined,
      })),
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

  async function handleRenderMedia(tool: "vhs" | "ffmpeg") {
    if (renderingTool) return;
    renderingTool = tool;
    renderOutput = null;
    const res = await renderMediaAsset({
      project: slugifyTitle(project || "taku"),
      tool,
      input_file:
        tool === "vhs" ? vhsInputFile.trim() || undefined : ffmpegInputFile.trim() || undefined,
      output_file:
        tool === "vhs" ? vhsOutputFile.trim() || undefined : ffmpegOutputFile.trim() || undefined,
    });
    renderingTool = null;

    if (res.ok) {
      renderOutput = res.data;
      if (res.data.ok) {
        toast.success(`Rendered ${res.data.output_path}`);
      } else if (res.data.status === "missing_cli") {
        toast.error(res.data.install_hint || `Install ${tool}: brew install ${tool}`);
      } else {
        toast.error(res.data.error || `${tool} render failed`);
      }
      await loadMediaLab();
      return;
    }
    if (res.offline) {
      toast.info("Backend offline");
      return;
    }
    toast.error(`Render failed (${res.status}): ${res.error}`);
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

  <Tabs.Root bind:value={activeTab} class="space-y-6">
    <Tabs.List class="inline-flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-1">
      <Tabs.Trigger
        value="storyboard"
        class="cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        Storyboard &amp; Voice ({beats.length})
      </Tabs.Trigger>
      <Tabs.Trigger
        value="assets"
        class="cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        Assets ({assets.length})
      </Tabs.Trigger>
      <Tabs.Trigger
        value="jobs"
        class="cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        Render Jobs ({jobs.length})
      </Tabs.Trigger>
    </Tabs.List>

    <Tabs.Content value="storyboard" class="space-y-6">
  <section class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-baseline gap-2.5">
        <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Storyboard timeline</h2>
        <span class="font-code text-xs text-muted tabular-nums">{beats.length} beats</span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5 text-xs">
          <button
            type="button"
            onclick={() => (mediaMode = "gif")}
            class={mediaMode === "gif"
              ? "cursor-pointer rounded-[4px] bg-surface px-2.5 py-1 font-medium text-ink shadow-[var(--shadow-control)]"
              : "cursor-pointer rounded-[4px] px-2.5 py-1 text-muted hover:text-ink"}
          >
            Silent GIF Loop
          </button>
          <button
            type="button"
            onclick={() => (mediaMode = "video")}
            class={mediaMode === "video"
              ? "cursor-pointer rounded-[4px] bg-surface px-2.5 py-1 font-medium text-ink shadow-[var(--shadow-control)]"
              : "cursor-pointer rounded-[4px] px-2.5 py-1 text-muted hover:text-ink"}
          >
            Narrated Video (Voice + Captions)
          </button>
        </div>
        {#if storyPaths?.storyboard_path}
          <a
            href={obsidianUrl(storyPaths.storyboard_path)}
            class="inline-flex items-center gap-1.5 text-xs text-accent-ink hover:underline"
          >
            <ExternalLink class="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
            <span>Open storyboard</span>
          </a>
        {/if}
        <Button variant="ghost" size="sm" loading={generatingVo} onclick={() => void handleVoiceoverScript()}>
          <AudioLines class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Voiceover Script</span>
        </Button>
        <Button variant="default" size="sm" onclick={addBeat}>
          <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Add Beat</span>
        </Button>
      </div>
    </div>

    {#if mediaStyles.length > 0}
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-code text-[11px] text-muted">30s styles:</span>
        {#each mediaStyles as style (style.id)}
          <button
            type="button"
            onclick={() => applyMediaStyle(style)}
            title={style.hint}
            class="cursor-pointer rounded-[var(--radius-control)] border border-rule bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-2 transition-colors hover:border-accent hover:text-ink"
          >
            {style.name}
          </button>
        {/each}
      </div>
    {/if}

    {#if voiceoverScript}
      <div class="space-y-1.5 rounded-[var(--radius-panel)] border border-accent/40 bg-surface p-3.5 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="font-medium text-ink">Voiceover Script</span>
            <Badge variant="accent">{voiceoverScript.word_count}w (~{voiceoverScript.estimated_sec}s)</Badge>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              onclick={() => {
                if (!voiceoverScript) return;
                void navigator.clipboard?.writeText(voiceoverScript.markdown);
                toast.success("Copied voiceover script");
              }}
              class="cursor-pointer font-code text-[11px] text-accent-ink hover:underline"
            >
              copy
            </button>
            <button
              type="button"
              onclick={() => (voiceoverScript = null)}
              class="cursor-pointer font-code text-[11px] text-muted hover:text-ink"
            >
              dismiss
            </button>
          </div>
        </div>
        <pre class="max-h-40 overflow-auto whitespace-pre-wrap font-code text-[11px] text-ink-2">{voiceoverScript.markdown}</pre>
      </div>
    {/if}

    <div class="grid gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
      {#each beats as beat, idx (beat.id)}
        <div
          role="listitem"
          draggable="true"
          ondragstart={() => (draggingBeatIdx = idx)}
          ondragover={(e) => e.preventDefault()}
          ondrop={() => {
            if (draggingBeatIdx !== null) dropBeat(draggingBeatIdx, idx);
            draggingBeatIdx = null;
          }}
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
              {#if speechSupported}
                <button
                  type="button"
                  onclick={() => toggleBeatVoice(idx)}
                  aria-label="Dictate beat narration"
                  class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-muted hover:bg-raised hover:text-ink"
                >
                  {#if listeningBeat === idx}
                    <MicOff class="h-3 w-3 text-accent" strokeWidth={1.85} />
                  {:else}
                    <Mic class="h-3 w-3" strokeWidth={1.85} />
                  {/if}
                </button>
              {/if}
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
              oninput={persistBeats}
              aria-label={`Beat ${idx + 1} timestamp`}
              class="h-7 px-2 font-code text-[11px]"
            />
            <Input
              surface="sunken"
              bind:value={beat.label}
              oninput={persistBeats}
              aria-label={`Beat ${idx + 1} label`}
              class="h-7 px-2 text-xs"
            />
          </div>
          <textarea
            rows={4}
            bind:value={beat.copy}
            onfocus={() => (activeBeat = idx)}
            oninput={persistBeats}
            aria-label={`Beat ${idx + 1} script`}
            class="w-full rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 py-2 text-xs leading-relaxed text-ink-2 placeholder:text-muted"
          ></textarea>
          <Input
            surface="sunken"
            bind:value={beat.cmd}
            oninput={persistBeats}
            placeholder="Optional CLI cmd (VHS Type)..."
            aria-label={`Beat ${idx + 1} CLI command`}
            class="h-7 px-2 font-code text-[11px]"
          />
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

  <details class="rounded-[var(--radius-panel)] border border-rule bg-surface">
    <summary class="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-ink">
      <span class="flex items-center gap-2">
        <AudioLines class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
        <span>Audio Waveform Visualizer</span>
      </span>
      <span class="font-code text-[11px] text-muted">{waveFileName || "Expand to inspect local audio"}</span>
    </summary>
    <div class="space-y-3 border-t border-rule p-3.5">
      <label class="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-rule-strong bg-raised/70 px-3 text-xs font-medium text-ink hover:bg-raised">
        <AudioLines class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
        <span>{waveFileName ? waveFileName : "Choose local audio file"}</span>
        <input type="file" accept="audio/*" onchange={(e) => void renderAudioWaveform(e)} class="sr-only" />
      </label>
      <canvas
        bind:this={waveCanvas}
        width={768}
        height={84}
        class="h-20 w-full rounded-[var(--radius-panel)] border border-rule bg-sunken"
      ></canvas>
    </div>
  </details>
    </Tabs.Content>

    <Tabs.Content value="assets" class="space-y-4">
  <section class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-baseline gap-2.5">
        <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Vault Media &amp; Files</h2>
        <span class="font-code text-[11px] text-muted tabular-nums">{filteredAssets.length} files</span>
      </div>
      {#if mediaProjects.length > 0}
        <select
          bind:value={mediaProjectFilter}
          aria-label="Filter media by project"
          class="h-8 cursor-pointer rounded-[var(--radius-control)] border border-rule bg-surface px-2.5 font-code text-xs text-ink"
        >
          <option value="">All projects</option>
          {#each mediaProjects as proj (proj)}
            <option value={proj}>{proj}</option>
          {/each}
        </select>
      {/if}
    </div>
    {#if filteredAssets.length > 0}
      <div class="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {#each filteredAssets as asset (asset.path)}
          <div class="flex flex-col gap-1.5 rounded-[var(--radius-panel)] border border-rule bg-surface p-2">
            <div class="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-[6px] border border-rule bg-sunken">
              {#if isImage(asset.filename)}
                <button
                  type="button"
                  onclick={() => void openAssetViewer(asset)}
                  class="h-full w-full cursor-pointer p-1"
                  aria-label={`Preview ${asset.project}/${asset.filename}`}
                >
                  <img
                    src={mediaFileUrl(asset.project, asset.filename)}
                    alt={`${asset.project}/${asset.filename}`}
                    class="h-full w-full object-contain"
                  />
                </button>
              {:else if isVideo(asset.filename)}
                <video
                  controls
                  preload="metadata"
                  src={mediaFileUrl(asset.project, asset.filename)}
                  class="h-full w-full rounded-[4px] bg-black"
                >
                  <track kind="captions" />
                </video>
              {:else if isAudio(asset.filename)}
                <audio controls src={mediaFileUrl(asset.project, asset.filename)} class="w-full px-2">
                  <track kind="captions" />
                </audio>
              {:else}
                <button
                  type="button"
                  onclick={() => void openAssetViewer(asset)}
                  class="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-1 text-muted transition-colors duration-100 hover:text-ink"
                >
                  <span class="font-code text-xs font-medium">{asset.kind}</span>
                  <span class="font-code text-[10px]">Click to preview</span>
                </button>
              {/if}
            </div>

            {#if inlineRenamePath === asset.path}
              <form
                onsubmit={(e) => {
                  e.preventDefault();
                  void handleRenameAsset(asset, inlineRenameDraft);
                }}
                class="flex items-center gap-1"
              >
                <input
                  type="text"
                  bind:value={inlineRenameDraft}
                  aria-label={`Rename ${asset.filename}`}
                  class="h-7 min-w-0 flex-1 rounded-[var(--radius-control)] border border-accent bg-sunken px-1.5 font-code text-[11px] text-ink focus:outline-none"
                />
                <Button type="submit" variant="accent" size="sm" class="h-7 px-2 text-[11px]">Save</Button>
                <button
                  type="button"
                  onclick={() => (inlineRenamePath = null)}
                  class="cursor-pointer px-1 font-code text-[10px] text-muted hover:text-ink"
                >
                  Cancel
                </button>
              </form>
            {:else}
              <div class="flex items-center justify-between gap-1.5 px-0.5">
                <button
                  type="button"
                  onclick={() => void openAssetViewer(asset)}
                  class="min-w-0 flex-1 cursor-pointer truncate text-left font-code text-[11px] text-ink hover:text-accent-ink"
                  title={`${asset.project}/${asset.filename}`}
                >
                  {asset.project}/{asset.filename}
                </button>
                <div class="flex shrink-0 items-center gap-0.5">
                  {#if confirmDeleteAssetPath === asset.path}
                    <Button variant="danger" size="sm" class="h-6 px-2 text-[10px]" onclick={() => void confirmRemoveAsset(asset)}>
                      Delete
                    </Button>
                    <button
                      type="button"
                      onclick={() => (confirmDeleteAssetPath = null)}
                      class="cursor-pointer px-1 font-code text-[10px] text-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                  {:else}
                    <button
                      type="button"
                      onclick={() => void openAssetViewer(asset)}
                      aria-label={`Preview ${asset.project}/${asset.filename}`}
                      title="Preview"
                      class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
                    >
                      <Eye class="h-3.5 w-3.5" strokeWidth={1.85} />
                    </button>
                    <a
                      href={mediaFileUrl(asset.project, asset.filename)}
                      download={asset.filename}
                      aria-label={`Download ${asset.project}/${asset.filename}`}
                      title="Download"
                      class="flex h-6 w-6 items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
                    >
                      <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
                    </a>
                    <button
                      type="button"
                      onclick={() => {
                        inlineRenamePath = asset.path;
                        inlineRenameDraft = asset.filename;
                        confirmDeleteAssetPath = null;
                      }}
                      aria-label={`Rename ${asset.project}/${asset.filename}`}
                      title="Rename"
                      class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
                    >
                      <Pencil class="h-3 w-3" strokeWidth={1.85} />
                    </button>
                    <button
                      type="button"
                      onclick={() => (confirmDeleteAssetPath = asset.path)}
                      aria-label={`Delete ${asset.project}/${asset.filename}`}
                      title="Delete"
                      class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
                    </button>
                  {/if}
                </div>
              </div>
            {/if}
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
    </Tabs.Content>

    <Tabs.Content value="jobs" class="space-y-6">
  <section class="space-y-4">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Local Media Renders</h2>
      <span class="font-code text-xs text-muted">media/{slugifyTitle(project || "taku")}/</span>
    </div>

    <div class="grid gap-4 md:grid-cols-2">
      <div class="space-y-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-4 text-xs">
        <div class="flex items-center justify-between gap-2">
          <span class="font-code font-medium text-ink">vhs (terminal tape)</span>
          <Badge variant={!offline && vhsTool?.installed ? "ok" : "muted"}>
            {offline ? "offline" : vhsTool?.installed ? "installed" : "missing"}
          </Badge>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <Input
            surface="sunken"
            bind:value={vhsInputFile}
            placeholder="demo.tape"
            aria-label="VHS input file"
            class="h-8 font-code text-[11px]"
          />
          <Input
            surface="sunken"
            bind:value={vhsOutputFile}
            placeholder="demo.gif"
            aria-label="VHS output file"
            class="h-8 font-code text-[11px]"
          />
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="accent"
            size="sm"
            loading={renderingTool === "vhs"}
            disabled={offline || !vhsTool?.installed || renderingTool !== null}
            onclick={() => void handleRenderMedia("vhs")}
          >
            <Play class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>{renderingTool === "vhs" ? "Rendering..." : "Render VHS"}</span>
          </Button>
          {#if !offline && !vhsTool?.installed}
            <span class="font-code text-[11px] text-muted">brew install vhs</span>
          {/if}
        </div>
      </div>

      <div class="space-y-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-4 text-xs">
        <div class="flex items-center justify-between gap-2">
          <span class="font-code font-medium text-ink">ffmpeg (video transcode)</span>
          <Badge variant={!offline && ffmpegTool?.installed ? "ok" : "muted"}>
            {offline ? "offline" : ffmpegTool?.installed ? "installed" : "missing"}
          </Badge>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <Input
            surface="sunken"
            bind:value={ffmpegInputFile}
            placeholder="demo.mp4"
            aria-label="FFmpeg input file"
            class="h-8 font-code text-[11px]"
          />
          <Input
            surface="sunken"
            bind:value={ffmpegOutputFile}
            placeholder="demo-out.mp4"
            aria-label="FFmpeg output file"
            class="h-8 font-code text-[11px]"
          />
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="accent"
            size="sm"
            loading={renderingTool === "ffmpeg"}
            disabled={offline || !ffmpegTool?.installed || renderingTool !== null}
            onclick={() => void handleRenderMedia("ffmpeg")}
          >
            <Play class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>{renderingTool === "ffmpeg" ? "Rendering..." : "Render FFmpeg"}</span>
          </Button>
          {#if !offline && !ffmpegTool?.installed}
            <span class="font-code text-[11px] text-muted">brew install ffmpeg</span>
          {/if}
        </div>
      </div>
    </div>

    {#if renderOutput}
      <div class="space-y-1.5 rounded-[var(--radius-panel)] border border-rule bg-sunken p-3 text-xs">
        <div class="flex items-center justify-between gap-2">
          <span class="font-code font-medium text-ink">
            {renderOutput.tool} ({renderOutput.status})
          </span>
          {#if renderOutput.output_path}
            <span class="font-code text-[11px] text-accent-ink">{renderOutput.output_path}</span>
          {/if}
        </div>
        {#if renderOutput.log_tail}
          <pre class="max-h-36 overflow-auto whitespace-pre-wrap font-code text-[11px] text-ink-2">{renderOutput.log_tail}</pre>
        {/if}
      </div>
    {/if}
  </section>

  <details class="rounded-[var(--radius-panel)] border border-rule bg-surface">
    <summary class="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-ink">
      <span>Automation &amp; Webhooks</span>
      <span class="font-code text-[11px] text-muted tabular-nums">{jobs.length} runs</span>
    </summary>
    <div class="space-y-3 border-t border-rule p-3.5">
      <form onsubmit={(e) => void handleTriggerHook(e)} class="flex max-w-md items-center gap-2">
        <Input
          type="text"
          surface="sunken"
          bind:value={hookName}
          placeholder="webhook name"
          aria-label="Webhook name"
          class="flex-1 font-code text-xs"
        />
        <Button type="submit" variant="default" size="sm" loading={triggering}>
          {#if triggering}
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
          {:else}
            <Play class="h-3.5 w-3.5" strokeWidth={1.85} />
          {/if}
          <span>{triggering ? "Triggering..." : "Trigger Hook"}</span>
        </Button>
      </form>

      {#if jobs.length > 0}
        <ul class="divide-y divide-rule border-t border-rule">
          {#each jobs.slice(0, 6) as job (job.id)}
            <li class="space-y-1 px-1 py-2.5 transition-colors duration-100 hover:bg-sunken/65">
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
        <p class="text-xs text-muted">
          {offline
            ? "Start taku-backend to inspect webhook job runs."
            : "No webhook job runs recorded yet."}
        </p>
      {/if}
    </div>
  </details>
    </Tabs.Content>
  </Tabs.Root>
</div>

<FileViewerModal
  bind:open={viewerOpen}
  title={viewerTitle}
  content={viewerContent}
  loading={viewerLoading}
  mediaUrl={viewerMediaUrl}
  mediaKind={viewerMediaKind}
  filename={viewerAsset?.filename ?? ""}
  onRename={viewerAsset ? (name) => handleRenameAsset(viewerAsset!, name) : undefined}
  onDelete={viewerAsset ? () => confirmRemoveAsset(viewerAsset!) : undefined}
/>
