<script lang="ts">
  import { Dialog } from "bits-ui";
  import { AlertTriangle, RefreshCw, Search, Sparkles, Trash2, X } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import {
    type LogAnalysisResult,
    type LogEntry,
    clearLogs,
    fetchLogAnalysis,
    fetchLogs,
  } from "../../lib/api";
  import { cn } from "../../lib/cn";
  import { app } from "../../lib/state.svelte";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";
  import Input from "./Input.svelte";

  let entries = $state<LogEntry[]>([]);
  let levelFilter = $state<"all" | "error" | "warn" | "info">("error");
  let query = $state("");
  let loading = $state(false);
  let offline = $state(false);
  let analysis = $state<LogAnalysisResult | null>(null);
  let analyzing = $state(false);

  async function handleAnalyze() {
    analyzing = true;
    const res = await fetchLogAnalysis();
    analyzing = false;
    if (res.ok) analysis = res.data;
    else if (res.offline) toast.info("Backend offline");
  }

  async function loadLogs() {
    loading = true;
    const res = await fetchLogs({
      level: levelFilter === "all" ? undefined : levelFilter,
      q: query.trim() || undefined,
      limit: 100,
    });
    loading = false;

    if (res.ok) {
      entries = res.data.entries;
      app.errorLogCount = res.data.error_count;
      offline = false;
      return;
    }
    if (res.offline) {
      offline = true;
    }
  }

  $effect(() => {
    if (app.logsOpen) {
      void levelFilter;
      void loadLogs();
    }
  });

  async function handleClear() {
    const res = await clearLogs();
    if (res.ok) {
      entries = [];
      app.errorLogCount = 0;
      toast.success("Cleared log history");
      return;
    }
    if (res.offline) toast.info("Backend offline");
  }

  function diagnoseEntry(entry: LogEntry) {
    app.logsOpen = false;
    const context = JSON.stringify(entry, null, 2);
    app.openAsk(
      context,
      `Diagnose this ${entry.level} from ${entry.source} (${entry.task}) and suggest the exact fix.`,
    );
  }
</script>

<Dialog.Root bind:open={app.logsOpen}>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[540px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <div class="flex items-center gap-2.5">
          <div class="flex h-7 w-7 items-center justify-center rounded-[6px] border border-rule bg-raised">
            <AlertTriangle class="h-4 w-4 text-accent" strokeWidth={1.85} />
          </div>
          <Dialog.Title class="font-editorial text-xl font-medium tracking-[-0.01em] text-ink">
            Diagnostic Logs
          </Dialog.Title>
          {#if app.errorLogCount > 0}
            <Badge variant="danger">{app.errorLogCount} err</Badge>
          {/if}
        </div>
        <div class="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onclick={() => void loadLogs()}>
            <RefreshCw class={cn("h-3.5 w-3.5", loading && "animate-spin")} strokeWidth={1.85} />
          </Button>
          <Button variant="ghost" size="sm" loading={analyzing} onclick={() => void handleAnalyze()}>
            <Sparkles class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
            <span>Analyze</span>
          </Button>
          <Button variant="ghost" size="sm" onclick={() => void handleClear()}>
            <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Clear</span>
          </Button>
          <Dialog.Close
            class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-110 hover:bg-raised hover:text-ink"
            aria-label="Close diagnostic logs"
          >
            <X class="h-4 w-4" strokeWidth={1.85} />
          </Dialog.Close>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 border-b border-rule px-6 py-3">
        <div class="inline-flex gap-0.5 rounded-[var(--radius-control)] border border-rule bg-sunken p-0.5">
          {#each ["error", "warn", "info", "all"] as const as lvl (lvl)}
            <button
              type="button"
              onclick={() => (levelFilter = lvl)}
              class={cn(
                "cursor-pointer rounded-[4px] px-2.5 py-1 text-xs font-medium transition-[background-color,color] duration-110",
                levelFilter === lvl
                  ? "bg-surface text-ink shadow-[var(--shadow-control)]"
                  : "text-muted hover:text-ink",
              )}
            >
              {lvl}
            </button>
          {/each}
        </div>

        <form
          onsubmit={(e) => {
            e.preventDefault();
            void loadLogs();
          }}
          class="relative min-w-[160px] flex-1"
        >
          <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            surface="sunken"
            bind:value={query}
            placeholder="Filter logs..."
            aria-label="Filter logs"
            class="h-8 pl-8 text-xs"
          />
        </form>
      </div>

      <div class="flex-1 overflow-y-auto px-6 py-4">
        {#if analysis}
          <div class="mb-4 space-y-2 rounded-[var(--radius-panel)] border border-accent/40 bg-surface p-3.5 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="font-medium text-ink">Root-cause summary</span>
              <button
                type="button"
                onclick={() => (analysis = null)}
                class="cursor-pointer font-code text-[11px] text-muted hover:text-ink"
              >
                dismiss
              </button>
            </div>
            <p class="font-code text-[11px] text-ink-2">{analysis.summary}</p>
            <ul class="list-disc space-y-0.5 pl-4 text-[11px] text-muted">
              {#each analysis.actions as act (act)}
                <li>{act}</li>
              {/each}
            </ul>
            <Button
              variant="accent"
              size="sm"
              onclick={() => {
                if (!analysis) return;
                app.logsOpen = false;
                app.openAsk("", analysis.ai_prompt);
              }}
            >
              <Sparkles class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Ask AI to fix</span>
            </Button>
          </div>
        {/if}
        {#if offline}
          <p class="border-t border-b border-rule py-5 text-sm text-muted">
            Backend offline. Start <span class="font-code text-ink-2">taku-backend</span> to inspect
            <span class="font-code text-ink-2">taku.log.jsonl</span>.
          </p>
        {:else if entries.length === 0}
          <p class="border-t border-b border-rule py-5 text-sm text-muted">
            No matching log entries. Clean run.
          </p>
        {:else}
          <ul class="divide-y divide-rule border-t border-b border-rule">
            {#each entries as entry, idx (`${entry.ts}-${idx}`)}
              <li class="space-y-2 py-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <Badge
                      variant={entry.level === "error"
                        ? "danger"
                        : entry.level === "warn"
                          ? "warn"
                          : "muted"}
                    >
                      {entry.level}
                    </Badge>
                    <span class="font-code text-xs font-medium text-ink">{entry.source}</span>
                    <span class="font-code text-[11px] text-muted">{entry.task}</span>
                  </div>
                  <span class="font-code text-[10px] text-muted tabular-nums">
                    {entry.ts.slice(11, 19)}
                  </span>
                </div>

                <p class="text-xs leading-relaxed text-ink-2">{entry.msg}</p>

                {#if entry.error}
                  <pre class="overflow-x-auto rounded-[var(--radius-control)] bg-sunken px-3 py-2 font-code text-[11px] text-danger">{entry.error}</pre>
                {/if}

                <div class="flex justify-end">
                  <Button variant="ghost" size="sm" onclick={() => diagnoseEntry(entry)}>
                    <Sparkles class="h-3 w-3 text-accent" strokeWidth={1.85} />
                    <span>Diagnose with AI</span>
                  </Button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
