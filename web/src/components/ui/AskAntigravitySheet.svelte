<script lang="ts">
  import SvelteMarkdown from "@humanspeak/svelte-markdown";
  import { Dialog } from "bits-ui";
  import { Check, Copy, Loader2, Send, Sparkles, Square, X } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import { streamAiPrompt } from "../../lib/api";
  import { app } from "../../lib/state.svelte";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";
  import Textarea from "./Textarea.svelte";

  const QUICK_PROMPTS = [
    { label: "Plan top 3 focus items", prompt: "Suggest a calm, realistic top-3 focus plan for today." },
    { label: "Tighten active draft", prompt: "Tighten this draft: cut fluff, keep concrete facts, and preserve my voice." },
    { label: "Draft launch angle", prompt: "Give me 3 non-hype hooks for a technical LinkedIn post based on this context." },
  ] as const;

  let prompt = $state("");
  let mode = $state<"ask" | "draft" | "brief" | "review">("ask");
  let output = $state("");
  let errorMsg = $state("");
  let streaming = $state(false);
  let copied = $state(false);
  let controller: AbortController | null = null;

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

  async function handleSubmit(e?: SubmitEvent) {
    e?.preventDefault();
    const clean = prompt.trim();
    if (!clean || streaming) return;

    stopStream();
    controller = new AbortController();
    streaming = true;
    output = "";
    errorMsg = "";

    await streamAiPrompt(
      {
        prompt: clean,
        context: app.askContext || undefined,
        mode,
      },
      {
        onChunk: (text) => {
          output += text;
        },
        onError: (msg) => {
          errorMsg = msg;
          streaming = false;
        },
        onDone: () => {
          streaming = false;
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
      class="taku-sheet-anim fixed inset-y-0 right-0 z-50 flex w-full max-w-[520px] flex-col border-l border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex items-center justify-between border-b border-rule px-6 py-4">
        <div class="flex items-center gap-2.5">
          <Sparkles class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
          <Dialog.Title class="font-editorial text-xl font-normal tracking-[-0.01em] text-ink">
            Ask Antigravity
          </Dialog.Title>
          <Badge variant="muted">agy -p</Badge>
        </div>
        <Dialog.Close
          class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-120 hover:bg-raised hover:text-ink"
          aria-label="Close Ask Antigravity"
        >
          <X class="h-4 w-4" strokeWidth={1.75} />
        </Dialog.Close>
      </div>

      <div class="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        <Dialog.Description class="text-xs leading-relaxed text-muted">
          Streams locally through your cached Google AI Pro login via <span class="font-code text-ink-2">POST /api/ai/prompt</span>. Zero API keys required.
        </Dialog.Description>

        <form onsubmit={(e) => void handleSubmit(e)} class="space-y-3">
          <div class="flex flex-wrap items-center gap-1.5">
            {#each ["ask", "draft", "brief", "review"] as const as m (m)}
              <button
                type="button"
                onclick={() => (mode = m)}
                class={mode === m
                  ? "cursor-pointer rounded-[4px] bg-raised px-2.5 py-1 text-xs font-medium text-ink"
                  : "cursor-pointer rounded-[4px] px-2.5 py-1 text-xs text-muted hover:bg-raised/60 hover:text-ink"}
              >
                {m}
              </button>
            {/each}
          </div>

          <Textarea
            rows={4}
            surface="sunken"
            bind:value={prompt}
            placeholder="Ask about your vault, tighten a draft, or plan today..."
            aria-label="Prompt for Antigravity"
            onkeydown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSubmit();
              }
            }}
          />

          {#if app.askContext}
            <div class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-sunken px-3 py-1.5 text-xs text-muted">
              <span class="truncate font-code">Context attached ({app.askContext.length} chars)</span>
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
                <Send class="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Run</span>
              </Button>
            {/if}
          </div>
        </form>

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
                <Button variant="ghost" size="sm" onclick={() => void copyOutput()}>
                  {#if copied}
                    <Check class="h-3.5 w-3.5 text-ok" strokeWidth={2} />
                    <span>Copied</span>
                  {:else}
                    <Copy class="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Copy</span>
                  {/if}
                </Button>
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
