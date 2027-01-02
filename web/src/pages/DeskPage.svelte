<script lang="ts">
  import SvelteMarkdown from "@humanspeak/svelte-markdown";
  import NumberFlow from "@number-flow/svelte";
  import {
    Check,
    Copy,
    ExternalLink,
    Loader2,
    Mic,
    MicOff,
    Pause,
    Pencil,
    Play,
    Plus,
    RotateCcw,
    Send,
    ShieldCheck,
    Sparkles,
    Square,
    Timer,
    Trash2,
    X,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import ProjectPill from "../components/ui/ProjectPill.svelte";
  import {
    type AiTier,
    type AiToolEvent,
    type ContentRecord,
    type DailyBrief,
    type FocusItem,
    type GenerateKitMood,
    type KirokuResponse,
    createSerialQueue,
    createTask,
    deleteFocusItem,
    fetchContent,
    fetchDaily,
    fetchKiroku,
    generateKit,
    streamAiPrompt,
    toggleOrAddFocus,
    updateFocusItem,
  } from "../lib/api";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";

  const STARTER_FOCUS: FocusItem[] = [
    { text: "Review Bun backend contracts and FTS5 index", done: false },
    { text: "Draft next OSS launch post inside Studio", done: false },
    { text: "Scan local repositories in Project Radar", done: false },
  ];

  const TIMER_PRESETS = [25, 15, 5] as const;

  const AUTOPILOT_STARTERS = [
    "Add a task for today",
    "Show recent errors",
    "Organize today's focus",
    "Draft a post from latest commits",
  ] as const;

  const TIER_HINTS: Record<AiTier, string> = {
    auto: "Auto: runs local instant commands at 0 Pro quota, falls back to Pro",
    instant: "Instant: <5ms deterministic local actions (0 Pro quota)",
    local: "Ollama: streams from local Ollama (0 Pro quota)",
    pro: "Pro: Antigravity CLI with full MCP tool access",
  };

  const MOODS: ReadonlyArray<{ id: GenerateKitMood; label: string }> = [
    { id: "ship-log", label: "Ship Log" },
    { id: "story", label: "Story" },
    { id: "technical", label: "Deep Tech" },
    { id: "calm", label: "Calm Minimal" },
  ];

  let generatingMood = $state<GenerateKitMood | null>(null);

  async function quickMoodKit(mood: GenerateKitMood) {
    const thought = autopilotPrompt.trim() || `Update on ${app.activeProject || "Taku"}`;
    generatingMood = mood;
    const res = await generateKit({
      thought,
      project: app.activeProject || undefined,
      mood,
      platform: "linkedin",
      create_tasks: false,
      use_ai: true,
    });
    generatingMood = null;
    if (res.ok) {
      app.activeDraftId = undefined;
      const safeTitle = (res.data.title || "Untitled draft").replace(/"/g, '\\"');
      app.studioDraft =
        res.data.markdown ||
        `---\ntitle: "${safeTitle}"\nplatform: "${res.data.platform || "linkedin"}"\nstatus: "draft"\nproject: "${res.data.project || app.activeProject || ""}"\n---\n\n${res.data.body}`;
      toast.success(`Generated ${mood} draft + ${res.data.created_tasks?.length ?? 0} tasks`);
      app.navigate("/studio");
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Generate failed (${res.status})`);
    }
  }

  let autopilotPrompt = $state("");
  let autopilotTier = $state<AiTier>("auto");
  let autopilotTools = $state<AiToolEvent[]>([]);
  let autopilotOutput = $state("");
  let autopilotError = $state("");
  let autopilotRunning = $state(false);
  let autopilotRequestId = $state<string | undefined>(undefined);
  let autopilotController: AbortController | null = null;
  let historyOpen = $state(false);
  const focusQueue = createSerialQueue();

  const chatScope = $derived(app.activeProject || "_global");
  const scopedReplies = $derived(app.deskChatByScope[chatScope] ?? []);

  function stopAutopilot() {
    if (autopilotController) {
      autopilotController.abort();
      autopilotController = null;
    }
    autopilotRunning = false;
  }

  async function runAutopilot(e?: SubmitEvent) {
    e?.preventDefault();
    const clean = autopilotPrompt.trim();
    if (!clean || autopilotRunning) return;

    stopAutopilot();
    autopilotController = new AbortController();
    autopilotRunning = true;
    autopilotOutput = "";
    autopilotError = "";
    autopilotTools = [];
    autopilotRequestId = undefined;

    await streamAiPrompt(
      { prompt: clean, mode: "ask", tier: autopilotTier, effort: "low" },
      {
        onStart: (data) => {
          if (typeof data.request_id === "string") autopilotRequestId = data.request_id;
        },
        onTool: (ev) => {
          const idx = autopilotTools.findIndex((t) => t.name === ev.name);
          if (idx >= 0) {
            autopilotTools = autopilotTools.map((t, i) => (i === idx ? ev : t));
          } else {
            autopilotTools = [...autopilotTools, ev];
          }
        },
        onChunk: (text) => {
          autopilotOutput += text;
        },
        onError: (msg) => {
          autopilotError = msg;
          autopilotRunning = false;
          app.appendDeskTurn(chatScope, {
            id: `turn-${Date.now()}`,
            prompt: clean,
            reply: msg,
            tools: [...autopilotTools],
            status: "error",
            created_at: new Date().toISOString(),
            request_id: autopilotRequestId,
          });
        },
        onDone: (data) => {
          const finalReply =
            autopilotOutput.trim() ||
            (typeof data.text === "string" && data.text.trim()) ||
            "Completed with no text output.";
          autopilotOutput = finalReply;
          autopilotRunning = false;
          app.appendDeskTurn(chatScope, {
            id: `turn-${Date.now()}`,
            prompt: clean,
            reply: finalReply,
            tools: [...autopilotTools],
            status: "done",
            created_at: new Date().toISOString(),
            request_id: autopilotRequestId,
          });
          app.deskVersion += 1;
          void app.refreshHealth();
          void app.refreshApprovals();
        },
      },
      autopilotController.signal,
    );

    autopilotRunning = false;
    autopilotController = null;
  }

  let daily = $state<DailyBrief | null>(null);
  let kiroku = $state<KirokuResponse | null>(null);
  let recentDocs = $state<ContentRecord[]>([]);
  let loadingDesk = $state(true);
  let offline = $state(false);
  let focusItems = $state<FocusItem[]>([]);
  let newFocus = $state("");
  let seeding = $state(false);

  const DESK_WIDGETS_KEY = "taku-desk-widgets";
  interface DeskWidgets {
    kiroku: boolean;
    reminders: boolean;
    recentDocs: boolean;
  }
  function readDeskWidgets(): DeskWidgets {
    const base: DeskWidgets = { kiroku: true, reminders: true, recentDocs: true };
    if (typeof window === "undefined") return base;
    try {
      const raw = window.localStorage.getItem(DESK_WIDGETS_KEY);
      if (!raw) return base;
      return { ...base, ...(JSON.parse(raw) as Partial<DeskWidgets>) };
    } catch {
      return base;
    }
  }
  let widgets = $state<DeskWidgets>(readDeskWidgets());
  function toggleWidget(key: keyof DeskWidgets) {
    widgets = { ...widgets, [key]: !widgets[key] };
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(DESK_WIDGETS_KEY, JSON.stringify(widgets));
      } catch {}
    }
  }

  let editingText = $state<string | null>(null);
  let editValue = $state("");
  let backlogOpen = $state(false);
  const activeFocusItems = $derived(focusItems.slice(0, 3));
  const backlogFocusItems = $derived(focusItems.slice(3));

  // Calm Focus Timer (silent Pomodoro tied to a focus item, zero streaks)
  let timerLabel = $state<string | null>(null);
  let timerMinutes = $state<number>(25);
  let timerRemaining = $state<number>(25 * 60);
  let timerRunning = $state(false);

  // Voice-to-Note via browser-native Web Speech API (Apple Dictation / macOS speech)
  let listening = $state(false);
  let speechSupported = $state(false);
  let recognitionRef: { stop: () => void } | null = null;

  $effect(() => {
    if (typeof window !== "undefined") {
      const w = window as unknown as Record<string, unknown>;
      speechSupported = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    }
  });

  $effect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      if (timerRemaining <= 1) {
        timerRemaining = 0;
        timerRunning = false;
        toast.success(timerLabel ? `Focus session complete: ${timerLabel}` : "Focus session complete");
        return;
      }
      timerRemaining -= 1;
    }, 1000);
    return () => clearInterval(id);
  });

  const formattedTimer = $derived.by(() => {
    const mins = Math.floor(timerRemaining / 60);
    const secs = timerRemaining % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  });

  function startTimerFor(label: string) {
    timerLabel = label;
    timerRemaining = timerMinutes * 60;
    timerRunning = true;
  }

  function selectTimerPreset(mins: number) {
    timerMinutes = mins;
    timerRemaining = mins * 60;
    timerRunning = false;
  }

  function closeTimer() {
    timerRunning = false;
    timerLabel = null;
  }

  function toggleVoiceCapture() {
    if (listening && recognitionRef) {
      recognitionRef.stop();
      listening = false;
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
      toast.info("Voice capture unavailable in this browser. macOS Dictation works in any input.");
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        newFocus = newFocus ? `${newFocus} ${transcript}` : transcript;
      }
    };
    rec.onerror = () => {
      listening = false;
      toast.info("Voice capture stopped.");
    };
    rec.onend = () => {
      listening = false;
      recognitionRef = null;
    };
    recognitionRef = rec;
    listening = true;
    rec.start();
  }

  async function loadDesk() {
    const [dailyRes, kirokuRes, contentRes] = await Promise.all([
      fetchDaily(),
      fetchKiroku(),
      fetchContent(),
    ]);
    loadingDesk = false;
    offline = !dailyRes.ok && dailyRes.offline && !kirokuRes.ok && kirokuRes.offline;

    if (dailyRes.ok) {
      daily = dailyRes.data;
      const items =
        dailyRes.data.backlog_items && dailyRes.data.backlog_items.length > 0
          ? dailyRes.data.backlog_items
          : dailyRes.data.backlog.map((text) => ({ text, done: false }));
      focusItems = items;
    } else if (offline) {
      focusItems = STARTER_FOCUS;
    }
    if (kirokuRes.ok) kiroku = kirokuRes.data;
    if (contentRes.ok) {
      recentDocs = [...contentRes.data].sort((a, b) =>
        (b.updated || "").localeCompare(a.updated || ""),
      );
    }
  }

  $effect(() => {
    void app.deskVersion;
    void loadDesk();
  });

  async function handleSeedDemo() {
    if (seeding) return;
    seeding = true;
    const res = await app.seedDemo();
    seeding = false;
    if (res.ok) {
      toast.success(`Loaded demo workspace (${res.data.seeded} files seeded)`);
    } else if (res.offline) {
      toast.info("Backend offline. Start taku-backend on 127.0.0.1:4177 first.");
    } else {
      toast.error(`Demo seed failed (${res.status})`);
    }
  }

  async function handleToggle(item: FocusItem) {
    focusItems = focusItems.map((f) => (f.text === item.text ? { ...f, done: !f.done } : f));
    await focusQueue.enqueue(async () => {
      const res = await toggleOrAddFocus(item.text, true);
      if (res.ok) {
        daily = res.data;
        if (res.data.backlog_items) focusItems = res.data.backlog_items;
      } else if (res.offline) {
        toast.info("Updated locally (backend offline)");
      }
    });
  }

  async function handleAdd(e: SubmitEvent) {
    e.preventDefault();
    const text = newFocus.trim();
    if (!text) return;
    const goesToBacklog = focusItems.length >= 3;
    newFocus = "";
    focusItems = [...focusItems, { text, done: false }];
    await focusQueue.enqueue(async () => {
      const res = await toggleOrAddFocus(text, false);
      if (res.ok) {
        daily = res.data;
        if (res.data.backlog_items) focusItems = res.data.backlog_items;
        if (goesToBacklog) {
          backlogOpen = true;
          toast.success("Added to daily backlog (Today's focus is at 3/3)");
        } else {
          toast.success("Added to Today's focus");
        }
      } else if (res.offline) {
        toast.info("Added locally (backend offline)");
      } else if (!res.aborted) {
        toast.error(`Save failed (${res.status})`);
      }
    });
  }

  function startEdit(item: FocusItem) {
    editingText = item.text;
    editValue = item.text;
  }

  async function commitEdit(item: FocusItem) {
    const next = editValue.trim();
    editingText = null;
    if (!next || next === item.text) return;
    focusItems = focusItems.map((f) => (f.text === item.text ? { ...f, text: next } : f));
    await focusQueue.enqueue(async () => {
      const res = await updateFocusItem(item.text, next, item.done);
      if (res.ok) {
        daily = res.data;
        if (res.data.backlog_items) focusItems = res.data.backlog_items;
        toast.success("Updated focus item");
      } else if (res.offline) {
        toast.info("Updated locally (backend offline)");
      } else if (!res.aborted) {
        toast.error(`Update failed (${res.status})`);
      }
    });
  }

  async function handleDelete(item: FocusItem) {
    focusItems = focusItems.filter((f) => f.text !== item.text);
    if (timerLabel === item.text) closeTimer();
    await focusQueue.enqueue(async () => {
      const res = await deleteFocusItem(item.text);
      if (res.ok) {
        daily = res.data;
        if (res.data.backlog_items) focusItems = res.data.backlog_items;
        toast.success("Removed focus item");
      } else if (res.offline) {
        toast.info("Removed locally (backend offline)");
      } else if (!res.aborted) {
        toast.error(`Delete failed (${res.status})`);
      }
    });
  }

  const reminders = $derived((daily?.reminders ?? []).slice(0, 3));
  const scopedRecentDocs = $derived.by(() => {
    const proj = app.activeProject.trim().toLowerCase();
    const filtered = proj
      ? recentDocs.filter((doc) => (doc.project ?? "").trim().toLowerCase() === proj)
      : recentDocs;
    return filtered.slice(0, 5);
  });
</script>

<div class="space-y-12">
  <section class="flex flex-wrap items-end justify-between gap-6 border-b border-rule pb-8">
    <div class="max-w-[62ch] space-y-3">
      <div class="flex flex-wrap items-baseline gap-4">
        <h1 class="optical-display font-editorial text-4xl font-medium leading-[1.08] tracking-[-0.025em] text-ink">
          A quiet desk for engineering, writing, and local craft.
        </h1>
        {#if daily?.date}
          <span class="font-code text-xs text-muted tabular-nums">{daily.date}</span>
        {/if}
      </div>
      <p class="text-sm leading-relaxed text-muted">
        Plain Markdown in ~/StudioVault with a rebuildable SQLite FTS5 index. Agents draft over MCP;
        you approve every consequential action.
      </p>
    </div>

    {#if focusItems.length === 0}
      <div class="flex flex-wrap items-center gap-2">
        <Button variant="default" loading={seeding} onclick={() => void handleSeedDemo()}>
          {#if seeding}
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
          {:else}
            <Sparkles class="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
          {/if}
          <span>{seeding ? "Loading..." : "Load Demo"}</span>
        </Button>
      </div>
    {/if}
  </section>

  <section class="space-y-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-5 shadow-[var(--shadow-panel)]">
    <form onsubmit={(e) => void runAutopilot(e)} class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-[240px] flex-1">
        <Sparkles
          class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-accent"
          strokeWidth={1.75}
        />
        <Input
          type="text"
          surface="sunken"
          bind:value={autopilotPrompt}
          placeholder="Tell Taku what to do — organize focus, draft a post, or update GitHub..."
          aria-label="Tell Taku what to do"
          class="h-10 pl-10 text-sm"
        />
      </div>
      {#if autopilotRunning}
        <Button variant="danger" size="md" onclick={stopAutopilot} class="h-10">
          <Square class="h-3.5 w-3.5" strokeWidth={2} />
          <span>Stop</span>
        </Button>
      {:else}
        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={!autopilotPrompt.trim()}
          class="h-10 px-4"
        >
          <Send class="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Run</span>
        </Button>
      {/if}
    </form>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-1.5">
        {#each AUTOPILOT_STARTERS as starter (starter)}
          <button
            type="button"
            onclick={() => (autopilotPrompt = starter)}
            class="cursor-pointer rounded-[4px] border border-rule bg-canvas px-2.5 py-1 text-xs text-muted transition-colors duration-100 hover:border-rule-strong hover:text-ink"
          >
            {starter}
          </button>
        {/each}
      </div>

      <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5 font-code text-[11px]">
        {#each ["auto", "instant", "local", "pro"] as const as t (t)}
          <button
            type="button"
            onclick={() => (autopilotTier = t)}
            title={TIER_HINTS[t]}
            class={autopilotTier === t
              ? "cursor-pointer rounded-[4px] bg-surface px-2 py-0.5 font-medium text-ink shadow-[var(--shadow-control)]"
              : "cursor-pointer rounded-[4px] px-2 py-0.5 text-muted hover:text-ink"}
          >
            {t}
          </button>
        {/each}
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-1.5 border-t border-rule pt-2.5 text-xs">
      <ProjectPill />
      <span class="font-code text-[11px] text-muted">Mood to draft + tasks:</span>
      {#each MOODS as m (m.id)}
        <button
          type="button"
          disabled={generatingMood !== null}
          onclick={() => void quickMoodKit(m.id)}
          class="cursor-pointer rounded-[4px] border border-rule bg-canvas px-2 py-0.5 text-[11px] text-ink-2 transition-colors duration-100 hover:border-accent hover:text-accent-ink disabled:opacity-50"
        >
          {generatingMood === m.id ? "..." : m.label}
        </button>
      {/each}
    </div>

    {#if autopilotTools.length > 0}
      <div class="flex flex-wrap items-center gap-2 pt-1">
        {#each autopilotTools as ev (ev.name)}
          <Badge
            variant={ev.status === "verified_done" || ev.status === "done"
              ? "ok"
              : ev.status === "no_op"
                ? "warn"
                : ev.status === "failed"
                  ? "danger"
                  : "accent"}
          >
            {ev.name} ({ev.status}){ev.summary ? `: ${ev.summary}` : ""}
          </Badge>
        {/each}
      </div>
    {/if}

    {#if autopilotError}
      <div class="rounded-[var(--radius-control)] bg-danger-soft px-3.5 py-2 text-xs text-danger">
        {autopilotError}
      </div>
    {/if}

    {#if autopilotOutput || autopilotRunning}
      <div class="space-y-2 border-t border-rule pt-3">
        <div class="flex items-center justify-between text-xs text-muted">
          <span class="inline-flex items-center gap-2 font-medium text-ink">
            {#if autopilotRunning}
              <Loader2 class="h-3.5 w-3.5 animate-spin text-accent" />
              <span>Autopilot working...</span>
            {:else}
              <span>Autopilot result</span>
              {#if autopilotRequestId}
                <span class="font-code text-[10px] font-normal text-muted">{autopilotRequestId}</span>
              {/if}
            {/if}
          </span>
          {#if !autopilotRunning && autopilotOutput}
            <div class="flex items-center gap-3">
              <button
                type="button"
                onclick={async () => {
                  await navigator.clipboard.writeText(autopilotOutput);
                  toast.success("Copied reply");
                }}
                class="inline-flex cursor-pointer items-center gap-1 text-xs text-muted hover:text-ink"
              >
                <Copy class="h-3 w-3" strokeWidth={1.85} />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onclick={() => (autopilotOutput = "")}
                class="cursor-pointer text-xs text-muted hover:text-ink"
              >
                Dismiss
              </button>
            </div>
          {/if}
        </div>
        <div class="taku-markdown space-y-2 text-sm leading-relaxed text-ink-2">
          <SvelteMarkdown source={autopilotOutput} />
        </div>
      </div>
    {/if}

    {#if scopedReplies.length > 0}
      <div class="border-t border-rule pt-2.5">
        <div class="flex items-center justify-between text-xs">
          <button
            type="button"
            onclick={() => (historyOpen = !historyOpen)}
            class="cursor-pointer font-code text-[11px] text-muted hover:text-ink"
          >
            {historyOpen ? "Hide" : "Show"} recent replies ({scopedReplies.length})
          </button>
          {#if historyOpen}
            <button
              type="button"
              onclick={() => app.clearDeskChat(chatScope)}
              class="cursor-pointer text-[11px] text-muted hover:text-danger"
            >
              Clear history
            </button>
          {/if}
        </div>
        {#if historyOpen}
          <ul class="mt-2.5 divide-y divide-rule border-t border-rule">
            {#each scopedReplies as turn (turn.id)}
              <li class="space-y-1.5 py-2.5 text-xs">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-medium text-ink">{turn.prompt}</span>
                  <div class="flex items-center gap-2 font-code text-[10px] text-muted">
                    {#if turn.request_id}
                      <span>{turn.request_id}</span>
                    {/if}
                    <button
                      type="button"
                      onclick={async () => {
                        await navigator.clipboard.writeText(turn.reply);
                        toast.success("Copied reply");
                      }}
                      class="cursor-pointer hover:text-ink"
                    >
                      Copy
                    </button>
                  </div>
                </div>
                <p class="whitespace-pre-wrap text-ink-2">{turn.reply}</p>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  </section>

  <div class="grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
    <section class="space-y-4">
      <div class="flex items-baseline justify-between gap-3">
        <div class="flex items-baseline gap-2.5">
          <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Today's focus</h2>
          <span class="font-code text-[11px] text-muted tabular-nums">
            {activeFocusItems.length}/3
          </span>
        </div>
        <a
          href={obsidianUrl("daily/backlog.md")}
          class="inline-flex items-center gap-1.5 text-xs text-accent-ink hover:underline"
        >
          <ExternalLink class="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span>Open backlog</span>
        </a>
      </div>

      {#if timerLabel}
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-rule bg-surface px-4 py-3 shadow-[var(--shadow-panel)]">
          <div class="min-w-0 space-y-0.5">
            <div class="flex items-center gap-2">
              <Timer class="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.75} />
              <span class="font-code text-lg font-medium text-ink tabular-nums">
                {formattedTimer}
              </span>
            </div>
            <p class="truncate text-xs text-muted">{timerLabel}</p>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            {#each TIMER_PRESETS as mins (mins)}
              <button
                type="button"
                onclick={() => selectTimerPreset(mins)}
                class={timerMinutes === mins
                  ? "cursor-pointer rounded-[4px] bg-raised px-2 py-1 font-code text-[11px] font-medium text-ink"
                  : "cursor-pointer rounded-[4px] px-2 py-1 font-code text-[11px] text-muted hover:text-ink"}
              >
                {mins}m
              </button>
            {/each}
            <Button
              variant="default"
              size="sm"
              onclick={() => (timerRunning = !timerRunning)}
              aria-label={timerRunning ? "Pause focus timer" : "Start focus timer"}
            >
              {#if timerRunning}
                <Pause class="h-3.5 w-3.5" strokeWidth={1.75} />
              {:else}
                <Play class="h-3.5 w-3.5" strokeWidth={1.75} />
              {/if}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onclick={() => {
                timerRunning = false;
                timerRemaining = timerMinutes * 60;
              }}
              aria-label="Reset focus timer"
            >
              <RotateCcw class="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
            <Button variant="ghost" size="sm" onclick={closeTimer} aria-label="Close focus timer">
              <X class="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
          </div>
        </div>
      {/if}

      <ul class="divide-y divide-rule border-t border-b border-rule">
        {#if loadingDesk}
          {#each [1, 2, 3] as n (n)}
            <li class="flex animate-pulse items-center gap-3 px-1.5 py-3.5">
              <div class="h-4 w-4 rounded bg-raised"></div>
              <div class="h-4 w-2/3 rounded bg-raised"></div>
            </li>
          {/each}
        {/if}
        {#each activeFocusItems as item (item.text)}
          <li class="group flex items-center justify-between gap-2 px-1.5 py-3 transition-colors duration-100 hover:bg-surface/65">
            {#if editingText === item.text}
              <form
                onsubmit={(e) => {
                  e.preventDefault();
                  void commitEdit(item);
                }}
                class="flex flex-1 items-center gap-2"
              >
                <Input
                  type="text"
                  surface="surface"
                  bind:value={editValue}
                  aria-label="Edit focus item"
                  class="h-8 flex-1 text-sm"
                />
                <Button type="submit" variant="primary" size="sm">Save</Button>
                <Button variant="ghost" size="sm" onclick={() => (editingText = null)}>Cancel</Button>
              </form>
            {:else}
              <label class="flex min-w-0 flex-1 cursor-pointer items-start gap-3.5 py-0.5">
                <span class="relative mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onchange={() => void handleToggle(item)}
                    class="peer sr-only"
                  />
                  <span
                    class="flex h-4 w-4 items-center justify-center rounded-[4px] border border-rule-strong bg-surface transition-[background-color,border-color,transform] duration-120 ease-out peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent active:scale-[0.94]"
                  >
                    {#if item.done}
                      <Check class="h-3 w-3 text-accent-on" strokeWidth={2.5} />
                    {/if}
                  </span>
                </span>
                <span
                  class={item.done
                    ? "text-sm leading-relaxed text-muted line-through transition-colors duration-120"
                    : "text-sm leading-relaxed text-ink transition-colors duration-120"}
                >
                  {item.text}
                </span>
              </label>

              <div class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-120 group-hover:opacity-100 focus-within:opacity-100">
                {#if item.done}
                  <button
                    type="button"
                    onclick={() => app.promoteToDraft(item.text, app.activeProject, "focus")}
                    title="Draft ship post from completed focus item"
                    class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-[10px] text-accent-ink hover:border-accent"
                  >
                    Draft post
                  </button>
                {:else}
                  <button
                    type="button"
                    onclick={async () => {
                      const res = await createTask({
                        title: item.text,
                        status: "todo",
                        project: app.activeProject || "",
                        priority: "medium",
                      });
                      if (res.ok) toast.success("Promoted to Board (To Do)");
                      else if (res.offline) toast.info("Backend offline");
                    }}
                    title="Promote focus item to Kanban Board"
                    class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-[10px] text-muted hover:text-ink"
                  >
                    To Board
                  </button>
                {/if}
                <button
                  type="button"
                  onclick={() => startTimerFor(item.text)}
                  title="Start calm focus timer"
                  aria-label={`Start focus timer for ${item.text}`}
                  class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"
                >
                  <Timer class="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onclick={() => startEdit(item)}
                  title="Edit item"
                  aria-label={`Edit ${item.text}`}
                  class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-100 hover:bg-raised hover:text-ink"
                >
                  <Pencil class="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onclick={() => void handleDelete(item)}
                  title="Delete item"
                  aria-label={`Delete ${item.text}`}
                  class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-100 hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 class="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            {/if}
          </li>
        {/each}
      </ul>

      <form onsubmit={(e) => void handleAdd(e)} class="flex items-center gap-2 pt-1">
        <Input
          type="text"
          surface="surface"
          bind:value={newFocus}
          placeholder="Quick-capture a focus item..."
          aria-label="Add focus item"
          class="flex-1"
        />
        {#if speechSupported}
          <Button
            variant={listening ? "accent" : "default"}
            size="md"
            onclick={toggleVoiceCapture}
            aria-label={listening ? "Stop voice capture" : "Voice-to-note capture"}
            title={listening ? "Stop listening" : "Voice-to-note capture"}
          >
            {#if listening}
              <MicOff class="h-3.5 w-3.5" strokeWidth={1.75} />
            {:else}
              <Mic class="h-3.5 w-3.5" strokeWidth={1.75} />
            {/if}
          </Button>
        {:else}
          <Button
            variant="ghost"
            size="md"
            disabled
            aria-label="Voice capture unavailable"
            title="Voice dictation unavailable in this browser (use macOS Dictation in any text input)"
          >
            <MicOff class="h-3.5 w-3.5" strokeWidth={1.75} />
          </Button>
        {/if}
        <Button type="submit" variant="default" size="md" disabled={!newFocus.trim()}>
          <Plus class="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Add</span>
        </Button>
      </form>

      {#if backlogFocusItems.length > 0}
        <div class="space-y-2 border-t border-rule pt-3">
          <button
            type="button"
            onclick={() => (backlogOpen = !backlogOpen)}
            aria-expanded={backlogOpen}
            class="cursor-pointer font-code text-xs text-muted hover:text-ink"
          >
            {backlogOpen ? "Hide" : "Show"} daily backlog ({backlogFocusItems.length})
          </button>
          {#if backlogOpen}
            <ul class="max-h-[280px] divide-y divide-rule overflow-y-auto border-t border-b border-rule">
              {#each backlogFocusItems as item (item.text)}
                <li class="flex items-center justify-between gap-2 px-1.5 py-2.5 text-sm">
                  <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onchange={() => void handleToggle(item)}
                      class="h-4 w-4 accent-accent cursor-pointer"
                    />
                    <span class={item.done ? "truncate text-muted line-through" : "truncate text-ink-2"}>
                      {item.text}
                    </span>
                  </label>
                  <button
                    type="button"
                    onclick={() => void handleDelete(item)}
                    aria-label={`Delete ${item.text}`}
                    class="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 class="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
    </section>

    <section class="space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span class="font-code text-[11px] text-muted">Desk widgets</span>
        <div class="flex flex-wrap items-center gap-1">
          {#each [
            { key: "kiroku" as const, label: "Kiroku" },
            { key: "recentDocs" as const, label: "Recent Docs" },
            { key: "reminders" as const, label: "Reminders" },
          ] as w (w.key)}
            <button
              type="button"
              onclick={() => toggleWidget(w.key)}
              aria-pressed={widgets[w.key]}
              class={widgets[w.key]
                ? "cursor-pointer rounded-[4px] border border-rule-strong bg-surface px-2 py-0.5 text-[11px] font-medium text-ink"
                : "cursor-pointer rounded-[4px] border border-rule px-2 py-0.5 text-[11px] text-muted hover:text-ink"}
            >
              {w.label}
            </button>
          {/each}
          <button
            type="button"
            onclick={() => app.navigate("/radar")}
            class="cursor-pointer rounded-[4px] border border-rule px-2 py-0.5 text-[11px] text-accent-ink hover:border-accent"
          >
            Weekly Digest
          </button>
        </div>
      </div>

      {#if widgets.kiroku}
      <div class="space-y-4">
        <div class="flex items-baseline justify-between gap-2">
          <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Unwind with Kiroku</h2>
          <div class="flex items-center gap-2.5">
            <span class="font-code text-[11px] text-muted">library.db</span>
            <button
              type="button"
              onclick={() => toggleWidget("kiroku")}
              class="cursor-pointer font-code text-[11px] text-muted hover:text-ink"
            >
              Hide
            </button>
          </div>
        </div>

        {#if kiroku?.available && kiroku.items.length > 0}
          <ul class="divide-y divide-rule border-t border-b border-rule">
            {#each kiroku.items.slice(0, 5) as item (item.title)}
              <li class="flex items-baseline justify-between gap-3 px-1.5 py-3.5 transition-colors duration-100 hover:bg-surface/65">
                <span class="font-editorial text-lg leading-snug text-ink">{item.title}</span>
                <div class="flex shrink-0 items-center gap-2">
                  <Badge variant="muted">{item.media_type}</Badge>
                  {#if item.progress}
                    <span class="font-code text-[11px] text-muted tabular-nums">
                      {item.progress}
                    </span>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-4">
            <p class="text-sm text-muted">
              {offline
                ? "Start taku-backend to read your active Kiroku watchlist."
                : "No active watching or reading items in Kiroku."}
            </p>
            {#if !offline}
              <Button variant="ghost" size="sm" onclick={() => void loadDesk()}>
                <span>Refresh</span>
              </Button>
            {/if}
          </div>
        {/if}
      </div>
      {/if}

      {#if widgets.recentDocs}
        <div class="space-y-3">
          <div class="flex items-baseline justify-between gap-2">
            <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Recent Docs</h2>
            <button
              type="button"
              onclick={() => app.navigate("/studio")}
              class="cursor-pointer text-xs text-accent-ink hover:underline"
            >
              Open Studio
            </button>
          </div>
          {#if scopedRecentDocs.length > 0}
            <ul class="max-h-[280px] divide-y divide-rule overflow-y-auto border-t border-b border-rule text-xs">
              {#each scopedRecentDocs as doc (doc.id)}
                <li class="flex items-center justify-between gap-2 px-1.5 py-2.5">
                  <span class="truncate font-medium text-ink">{doc.title || doc.slug}</span>
                  <div class="flex shrink-0 items-center gap-2">
                    <Badge variant="muted">{doc.platform}</Badge>
                    {#if doc.updated}
                      <span class="font-code text-[10px] text-muted tabular-nums">{doc.updated}</span>
                    {/if}
                  </div>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="border-t border-b border-rule py-3 text-xs text-muted">
              {app.activeProject ? `No recent drafts for ${app.activeProject}.` : "No recent drafts yet."}
            </p>
          {/if}
        </div>
      {/if}

      {#if widgets.reminders}
        <div class="space-y-3">
          <div class="flex items-baseline justify-between gap-2">
            <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Apple Reminders</h2>
            <button
              type="button"
              onclick={() => toggleWidget("reminders")}
              class="cursor-pointer font-code text-[11px] text-muted hover:text-ink"
            >
              Hide
            </button>
          </div>
          {#if reminders.length > 0}
            <ul class="divide-y divide-rule border-t border-b border-rule text-sm text-ink-2">
              {#each reminders as rem (rem)}
                <li class="px-1.5 py-3">{rem}</li>
              {/each}
            </ul>
          {:else}
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-rule bg-surface px-4 py-3 text-xs text-muted">
              <span>
                {offline
                  ? "Start taku-backend to load Apple Reminders."
                  : "No open Apple Reminders right now."}
              </span>
              {#if !offline}
                <Button variant="ghost" size="sm" onclick={() => void loadDesk()}>
                  <span>Refresh</span>
                </Button>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </section>
  </div>
</div>
