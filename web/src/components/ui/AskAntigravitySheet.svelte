<script lang="ts">
  import SvelteMarkdown from "@humanspeak/svelte-markdown";
  import { Dialog } from "bits-ui";
  import {
    Check,
    Copy,
    Cpu,
    FileText,
    GitBranch,
    Kanban,
    Loader2,
    PenLine,
    Send,
    Sparkles,
    Square,
    Terminal,
    Wrench,
    X,
    Zap,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import {
    type AiEffort,
    type AiProviderKind,
    type AiRoutingPolicy,
    type AiTier,
    type AiToolEvent,
    type TaskTreeResult,
    fetchAiRouting,
    runTaskTree,
    saveAiRouting,
    saveContent,
    slugifyTitle,
    streamAiPrompt,
  } from "../../lib/api";
  import { cn } from "../../lib/cn";
  import { app } from "../../lib/state.svelte";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";
  import ProjectPill from "./ProjectPill.svelte";
  import SelectMenu from "./SelectMenu.svelte";
  import Textarea from "./Textarea.svelte";

  const PROVIDER_OPTIONS: Array<{ value: AiProviderKind; label: string; hint: string }> = [
    { value: "instant", label: "Instant (0 quota)", hint: "Deterministic local engine" },
    { value: "ollama", label: "Ollama (local)", hint: "127.0.0.1:11434" },
    { value: "mlx-serve", label: "mlx-serve (local)", hint: "127.0.0.1:8080" },
    { value: "rapid-mlx", label: "Rapid-MLX (local)", hint: "127.0.0.1:8081" },
    { value: "agy", label: "Antigravity CLI", hint: "Pro quota" },
    { value: "claude", label: "Claude CLI", hint: "Pro quota" },
    { value: "codex", label: "Codex CLI", hint: "Pro quota" },
  ];

  const TIERS: ReadonlyArray<{ id: AiTier; label: string; hint: string }> = [
    { id: "auto", label: "Auto", hint: "0 quota when possible" },
    { id: "instant", label: "Instant", hint: "0 quota local" },
    { id: "local", label: "Ollama", hint: "Local model" },
    { id: "pro", label: "Pro", hint: "Antigravity CLI" },
  ];

  const QUICK_PROMPTS = [
    { label: "Add task", prompt: "add task Ship Ink & Paper studio polish" },
    { label: "Show errors", prompt: "show errors" },
    { label: "Tighten draft", prompt: "Tighten this draft: cut fluff and keep concrete facts." },
  ] as const;

  let prompt = $state("");
  let tier = $state<AiTier>("auto");
  let effort = $state<AiEffort>("low");
  let output = $state("");
  let activeTierLabel = $state("");
  let toolEvents = $state<AiToolEvent[]>([]);
  let errorMsg = $state("");
  let streaming = $state(false);
  const CHAT_MODES = [
    { id: "quick", label: "Quick Action", when: "Local commands (add task/focus, check logs) — 0 tokens" },
    { id: "story", label: "Story Draft", when: "Friction → pivot → lesson post for LinkedIn/X" },
    { id: "deep", label: "Deep Tech", when: "Architecture, trade-offs & concrete numbers" },
    { id: "review", label: "Review", when: "Tighten prose, flag hype & weak hooks" },
    { id: "task", label: "Task Runner", when: "Step-by-step decision tree with human gates" },
  ] as const;

  let chatMode = $state<(typeof CHAT_MODES)[number]["id"]>("quick");
  const activeModeHint = $derived(CHAT_MODES.find((m) => m.id === chatMode)?.when ?? "");

  interface ChatMessage {
    role: "user" | "assistant";
    text: string;
    tier?: string;
  }
  let messages = $state<ChatMessage[]>([]);
  let taskTree = $state<TaskTreeResult | null>(null);
  let runningTree = $state(false);

  async function executeTaskTree(taskId: string, decision?: "approve" | "mark_done" | "skip") {
    runningTree = true;
    const res = await runTaskTree(taskId, decision ? { decision } : undefined);
    runningTree = false;
    if (res.ok) {
      taskTree = res.data;
      chatMode = "task";
      app.deskVersion += 1;
      void app.refreshApprovals();
      if (decision) toast.success(`Task tree: ${decision.replace("_", " ")}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Task tree failed (${res.status})`);
    }
  }

  $effect(() => {
    if (app.askOpen && app.askTaskId) {
      const id = app.askTaskId;
      app.askTaskId = null;
      void executeTaskTree(id);
    }
  });

  let copied = $state(false);
  let savingToStudio = $state(false);
  let controller: AbortController | null = null;
  let routing = $state<AiRoutingPolicy | null>(null);
  let activeProvider = $derived<AiProviderKind>(routing?.active_provider ?? "instant");
  let hotSwapOptions = $derived.by(() => {
    const enabled = (routing?.providers ?? []).filter((p) => p.enabled);
    if (enabled.length > 0) {
      return enabled.map((p) => ({
        value: p.id,
        label: p.name,
        hint: p.default_model ? `${p.kind} / ${p.default_model}` : p.kind,
      }));
    }
    return PROVIDER_OPTIONS;
  });
  let activeProviderHint = $derived(
    hotSwapOptions.find((p) => p.value === activeProvider)?.hint ?? "Local first",
  );

  $effect(() => {
    if (!app.askOpen) return;
    let active = true;
    void fetchAiRouting().then((res) => {
      if (active && res.ok) routing = res.data;
    });
    return () => {
      active = false;
    };
  });

  async function handleHotSwap(next: string) {
    const provider = next as AiProviderKind;
    const matched = routing?.providers?.find((p) => p.id === provider);
    const res = await saveAiRouting({
      active_provider: provider,
      ...(matched?.default_model ? { active_model: matched.default_model } : {}),
    });
    if (res.ok) {
      routing = res.data;
      toast.success(`Swapped default model to ${provider}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Hot-swap failed (${res.status})`);
    }
  }

  $effect(() => {
    if (app.askOpen && app.askPrompt) {
      prompt = app.askPrompt;
      app.askPrompt = "";
    }
  });

  function stopStream() {
    if (controller) {
      controller.abort();
      controller = null;
    }
    streaming = false;
  }

  function upsertToolEvent(ev: AiToolEvent) {
    const idx = toolEvents.findIndex((t) => t.name === ev.name);
    if (idx >= 0) {
      toolEvents = toolEvents.map((t, i) => (i === idx ? ev : t));
    } else {
      toolEvents = [...toolEvents, ev];
    }
  }

  async function handleSubmit(e?: SubmitEvent) {
    e?.preventDefault();
    const clean = prompt.trim();
    if (!clean || streaming) return;

    stopStream();
    const recentHistory = messages
      .slice(-6)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`)
      .join("\n\n");
    const modePrefix =
      chatMode === "story"
        ? "[Mode: Story Draft — anchor on concrete friction, pivot, and one honest lesson]\n"
        : chatMode === "deep"
          ? "[Mode: Deep Tech — focus on architecture, constraints, and real numbers]\n"
          : chatMode === "review"
            ? "[Mode: Review — tighten wording, cut fluff/hype, flag weak openings]\n"
            : "";
    messages = [...messages, { role: "user", text: clean }];
    prompt = "";
    controller = new AbortController();
    streaming = true;
    output = "";
    errorMsg = "";
    toolEvents = [];
    activeTierLabel = "";

    const ollamaModel =
      tier === "local"
        ? routing?.providers?.find((p) => p.id === "ollama")?.default_model?.trim() ||
          (routing?.active_provider === "ollama" ? routing?.active_model?.trim() : undefined) ||
          undefined
        : undefined;

    await streamAiPrompt(
      {
        prompt: `${modePrefix}${clean}`,
        context: [app.askContext, recentHistory ? `Recent conversation:\n${recentHistory}` : ""]
          .filter(Boolean)
          .join("\n\n---\n\n") || undefined,
        project: app.activeProject || undefined,
        tier,
        ...(ollamaModel ? { ollama_model: ollamaModel } : {}),
        effort,
      },
      {
        onStart: (data) => {
          if (typeof data.tier === "string") activeTierLabel = data.tier;
        },
        onTool: (tool) => {
          upsertToolEvent(tool);
        },
        onChunk: (text) => {
          output += text;
        },
        onError: (msg) => {
          errorMsg = msg;
          streaming = false;
        },
        onDone: () => {
          streaming = false;
          if (output.trim()) {
            messages = [...messages, { role: "assistant", text: output, tier: activeTierLabel || undefined }];
            output = "";
          }
          app.deskVersion += 1;
          void app.refreshHealth();
          void app.refreshApprovals();
        },
      },
      controller.signal,
    );

    streaming = false;
    controller = null;
  }

  async function copyOutput() {
    if (!output.trim()) return;
    try {
      await navigator.clipboard.writeText(output);
      copied = true;
      toast.success("Copied response");
      setTimeout(() => {
        copied = false;
      }, 1600);
    } catch {
      toast.error("Clipboard unavailable");
    }
  }

  async function saveToStudio(text: string) {
    const body = text.trim();
    if (!body || savingToStudio) return;
    savingToStudio = true;
    const firstLine = body
      .split(/\r?\n/)
      .map((l) => l.replace(/^#+\s*/, "").trim())
      .find((l) => l.length > 0);
    const title = (firstLine || "AI Draft").slice(0, 72);
    const res = await saveContent({
      slug: slugifyTitle(title),
      title,
      platform: "linkedin",
      status: "draft",
      project: app.activeProject || undefined,
      body,
    });
    savingToStudio = false;
    if (res.ok) {
      app.deskVersion += 1;
      toast.success(`Saved "${res.data.title}" to Studio`);
    } else if (res.offline) {
      toast.info("Backend offline. Start backend to save draft.");
    } else {
      toast.error(`Save to Studio failed (${res.status})`);
    }
  }
</script>

<Dialog.Root
  bind:open={app.askOpen}
  onOpenChange={(open) => {
    if (!open) stopStream();
  }}
>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[540px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <div class="flex items-center gap-2.5">
          <div class="flex h-7 w-7 items-center justify-center rounded-[6px] border border-rule bg-raised">
            <Sparkles class="h-4 w-4 text-accent" strokeWidth={1.85} />
          </div>
          <Dialog.Title class="font-editorial text-xl font-medium tracking-[-0.01em] text-ink">
            Ask Taku AI
          </Dialog.Title>
          <ProjectPill />
          {#if activeTierLabel}
            <Badge variant="accent">{activeTierLabel}</Badge>
          {/if}
        </div>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-110 hover:bg-raised hover:text-ink"
          aria-label="Close Ask Taku AI"
        >
          <X class="h-4 w-4" strokeWidth={1.85} />
        </Dialog.Close>
      </div>

      <div class="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        <Dialog.Description class="text-xs leading-relaxed text-muted">
          3-tier router: deterministic local commands run in &lt;5ms at 0 Pro quota, Ollama handles
          local summaries, and Antigravity Pro runs complex tasks with <span class="font-code text-ink-2">--effort {effort}</span>.
        </Dialog.Description>

        <form onsubmit={(e) => void handleSubmit(e)} class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
              {#each TIERS as t (t.id)}
                <button
                  type="button"
                  onclick={() => (tier = t.id)}
                  title={t.hint}
                  class={cn(
                    "cursor-pointer rounded-[4px] px-2.5 py-1 text-xs font-medium transition-[background-color,color] duration-110",
                    tier === t.id
                      ? "bg-surface text-ink shadow-[var(--shadow-control)]"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {t.label}
                </button>
              {/each}
            </div>

            <div class="inline-flex items-center gap-1 font-code text-[11px] text-muted">
              <span>effort</span>
              {#each ["low", "medium", "high"] as const as ef (ef)}
                <button
                  type="button"
                  onclick={() => (effort = ef)}
                  class={cn(
                    "cursor-pointer rounded-[4px] px-1.5 py-0.5 text-[11px] transition-colors duration-100",
                    effort === ef ? "bg-raised font-medium text-ink" : "hover:text-ink",
                  )}
                >
                  {ef}
                </button>
              {/each}
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-rule bg-sunken/70 px-2.5 py-1.5">
            <div class="flex items-center gap-2">
              <span class="font-code text-[11px] text-muted">Hot-swap</span>
              <div class="w-44">
                <SelectMenu
                  value={activeProvider}
                  options={hotSwapOptions.map((p) => ({ value: p.value, label: p.label }))}
                  ariaLabel="Hot-swap AI provider"
                  onchange={(v) => void handleHotSwap(v)}
                />
              </div>
            </div>
            <span class="font-code text-[10px] text-muted">{activeProviderHint}</span>
          </div>

          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-1">
              {#each CHAT_MODES as cm (cm.id)}
                <button
                  type="button"
                  onclick={() => (chatMode = cm.id)}
                  class={cn(
                    "cursor-pointer rounded-[6px] border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    chatMode === cm.id
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-rule bg-surface text-muted hover:border-rule-strong hover:text-ink",
                  )}
                >
                  {cm.label}
                </button>
              {/each}
              {#if messages.length > 0 || taskTree}
                <button
                  type="button"
                  onclick={() => {
                    messages = [];
                    taskTree = null;
                    output = "";
                  }}
                  class="ml-auto cursor-pointer font-code text-[11px] text-muted hover:text-ink"
                >
                  Clear chat
                </button>
              {/if}
            </div>
            <p class="font-code text-[11px] text-muted">{activeModeHint}</p>
          </div>

          {#if taskTree}
            <div class="space-y-2.5 rounded-[var(--radius-panel)] border border-accent/40 bg-surface p-3.5 text-xs">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="font-medium text-ink">Task Tree: {taskTree.task_title}</span>
                  <Badge variant="accent">{taskTree.branch}</Badge>
                  <Badge variant="muted">{taskTree.token_estimate} tok</Badge>
                </div>
                <Badge variant={taskTree.status === "completed" ? "ok" : "warn"}>
                  {taskTree.status === "completed" ? "done" : "needs you"}
                </Badge>
              </div>
              <ol class="space-y-1.5 border-t border-rule pt-2">
                {#each taskTree.steps as step (step.id)}
                  <li class="flex items-start justify-between gap-2 text-[11px]">
                    <div class="min-w-0">
                      <span class="font-medium text-ink">{step.label}</span>
                      <span class="ml-1.5 text-muted">{step.detail}</span>
                    </div>
                    <Badge
                      variant={step.status === "done"
                        ? "ok"
                        : step.status === "needs_human"
                          ? "warn"
                          : "muted"}
                    >
                      {step.model_tier}
                    </Badge>
                  </li>
                {/each}
              </ol>
              {#if taskTree.status === "awaiting_human"}
                <div class="space-y-2 border-t border-rule pt-2.5">
                  <p class="text-[11px] text-ink-2">{taskTree.human_prompt}</p>
                  <div class="flex flex-wrap gap-1.5">
                    {#if taskTree.choices?.includes("approve")}
                      <Button
                        variant="accent"
                        size="sm"
                        loading={runningTree}
                        onclick={() => taskTree && void executeTaskTree(taskTree.task_id, "approve")}
                      >
                        Approve &amp; Queue
                      </Button>
                    {/if}
                    <Button
                      variant="default"
                      size="sm"
                      loading={runningTree}
                      onclick={() => taskTree && void executeTaskTree(taskTree.task_id, "mark_done")}
                    >
                      Mark Done
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={runningTree}
                      onclick={() => taskTree && void executeTaskTree(taskTree.task_id, "skip")}
                    >
                      Skip
                    </Button>
                  </div>
                </div>
              {/if}
            </div>
          {/if}

          {#if messages.length > 0}
            <div class="max-h-56 space-y-2 overflow-y-auto rounded-[var(--radius-panel)] border border-rule bg-sunken/60 p-3">
              {#each messages as msg, i (`${msg.role}-${i}`)}
                <div
                  class={cn(
                    "rounded-[var(--radius-control)] px-3 py-2 text-xs leading-relaxed",
                    msg.role === "user"
                      ? "ml-8 bg-accent-soft text-ink"
                      : "mr-6 border border-rule bg-surface text-ink-2",
                  )}
                >
                  <div class="mb-0.5 flex items-center justify-between font-code text-[10px] text-muted">
                    <span>{msg.role === "user" ? "You" : "Taku AI"}</span>
                    {#if msg.tier}
                      <span>{msg.tier}</span>
                    {/if}
                  </div>
                  <div class="whitespace-pre-wrap">{msg.text}</div>
                  {#if msg.role === "assistant"}
                    <div class="mt-2 flex justify-end border-t border-rule/60 pt-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={savingToStudio}
                        onclick={() => void saveToStudio(msg.text)}
                      >
                        <PenLine class="h-3 w-3" strokeWidth={1.85} />
                        <span>Save to Studio</span>
                      </Button>
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}

          <Textarea
            rows={4}
            surface="sunken"
            bind:value={prompt}
            placeholder="Run a local command, add a task, inspect errors, or ask Antigravity Pro..."
            aria-label="Prompt for Taku AI"
            onkeydown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSubmit();
              }
            }}
          />

          {#if app.askContext}
            <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-rule bg-sunken px-3 py-1.5 text-xs text-muted">
              <span class="inline-flex items-center gap-2 truncate font-code">
                <FileText class="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.85} />
                <span>Pre-fed context ({app.askContext.length} chars)</span>
              </span>
              <button
                type="button"
                onclick={() => (app.askContext = "")}
                class="cursor-pointer text-xs text-accent-ink hover:underline"
              >
                Clear
              </button>
            </div>
          {/if}

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap gap-1.5">
              {#each QUICK_PROMPTS as q (q.label)}
                <button
                  type="button"
                  onclick={() => (prompt = q.prompt)}
                  class="cursor-pointer rounded-[4px] border border-rule bg-surface px-2 py-1 text-[11px] text-muted transition-colors duration-100 hover:border-rule-strong hover:text-ink"
                >
                  {q.label}
                </button>
              {/each}
            </div>

            {#if streaming}
              <Button variant="danger" size="sm" onclick={stopStream}>
                <Square class="h-3 w-3" strokeWidth={2} />
                <span>Stop</span>
              </Button>
            {:else}
              <Button type="submit" variant="accent" size="sm" disabled={!prompt.trim()}>
                <Send class="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Run</span>
              </Button>
            {/if}
          </div>
        </form>

        {#if toolEvents.length > 0}
          <div class="space-y-2 border-t border-rule pt-4">
            <span class="text-xs font-medium text-muted">Active tools</span>
            <div class="flex flex-col gap-2">
              {#each toolEvents as ev (ev.name)}
                <div class="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-rule bg-surface px-3 py-2">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-rule bg-raised">
                      {#if ev.icon === "zap" || ev.name.includes("instant")}
                        <Zap class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                      {:else if ev.icon === "git" || ev.name.includes("github") || ev.name.includes("radar")}
                        <GitBranch class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                      {:else if ev.icon === "kanban" || ev.name.includes("task")}
                        <Kanban class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                      {:else if ev.icon === "cpu" || ev.name.includes("ollama")}
                        <Cpu class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                      {:else if ev.icon === "terminal"}
                        <Terminal class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                      {:else}
                        <Wrench class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                      {/if}
                    </div>
                    <div class="min-w-0">
                      <div class="font-code text-xs font-medium text-ink">{ev.name}</div>
                      {#if ev.summary}
                        <div class="truncate text-[11px] text-muted">{ev.summary}</div>
                      {/if}
                      {#if ev.artifact_path}
                        <div class="truncate font-code text-[10px] text-muted">{ev.artifact_path}</div>
                      {/if}
                    </div>
                  </div>
                  {#if ev.status === "running"}
                    <Loader2 class="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                  {:else if ev.status === "verified_done"}
                    <Badge variant="ok">verified_done</Badge>
                  {:else if ev.status === "no_op"}
                    <Badge variant="warn">no_op</Badge>
                  {:else if ev.status === "failed"}
                    <Badge variant="danger">failed</Badge>
                  {:else}
                    <Badge variant="ok">done</Badge>
                  {/if}
                </div>
              {/each}
            </div>
          </div>
        {/if}

        {#if errorMsg}
          <div class="rounded-[var(--radius-control)] bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
            {errorMsg}
          </div>
        {/if}

        {#if output || streaming}
          <div class="space-y-3 border-t border-rule pt-4">
            <div class="flex items-center justify-between">
              <span class="inline-flex items-center gap-2 text-xs font-medium text-ink">
                {#if streaming}
                  <Loader2 class="h-3.5 w-3.5 animate-spin text-accent" />
                  <span>Streaming response...</span>
                {:else}
                  <span>Response</span>
                {/if}
              </span>
              {#if output}
                <div class="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={savingToStudio}
                    onclick={() => void saveToStudio(output)}
                  >
                    <PenLine class="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>Save to Studio</span>
                  </Button>
                  <Button variant="ghost" size="sm" onclick={() => void copyOutput()}>
                    {#if copied}
                      <Check class="h-3.5 w-3.5 text-ok" strokeWidth={2} />
                      <span>Copied</span>
                    {:else}
                      <Copy class="h-3.5 w-3.5" strokeWidth={1.85} />
                      <span>Copy</span>
                    {/if}
                  </Button>
                </div>
              {/if}
            </div>

            <div class="taku-markdown space-y-2.5 text-sm leading-relaxed text-ink-2">
              <SvelteMarkdown source={output} />
            </div>
          </div>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
