<script lang="ts">
  import NumberFlow from "@number-flow/svelte";
  import { ArrowUpRight, Plus, ShieldCheck, Sparkles } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import {
    type DailyBrief,
    type FocusItem,
    type KirokuResponse,
    fetchDaily,
    fetchKiroku,
    toggleOrAddFocus,
  } from "../lib/api";
  import { obsidianUrl } from "../lib/obsidian";
  import { app } from "../lib/state.svelte";

  const STARTER_FOCUS: FocusItem[] = [
    { text: "Review Blood backend contracts and FTS5 index", done: false },
    { text: "Draft next OSS launch post inside Studio", done: false },
    { text: "Scan local repositories in Project Radar", done: false },
  ];

  let daily = $state<DailyBrief | null>(null);
  let kiroku = $state<KirokuResponse | null>(null);
  let offline = $state(false);
  let focusItems = $state<FocusItem[]>(STARTER_FOCUS);
  let newFocus = $state("");
  let seeding = $state(false);

  async function loadDesk() {
    const [dailyRes, kirokuRes] = await Promise.all([fetchDaily(), fetchKiroku()]);
    offline = !dailyRes.ok && dailyRes.offline && !kirokuRes.ok && kirokuRes.offline;

    if (dailyRes.ok) {
      daily = dailyRes.data;
      const items =
        dailyRes.data.backlog_items && dailyRes.data.backlog_items.length > 0
          ? dailyRes.data.backlog_items
          : dailyRes.data.backlog.map((text) => ({ text, done: false }));
      if (items.length > 0) focusItems = items;
    }
    if (kirokuRes.ok) kiroku = kirokuRes.data;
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
    const res = await toggleOrAddFocus(item.text, true);
    if (res.ok) {
      daily = res.data;
      if (res.data.backlog_items) focusItems = res.data.backlog_items;
    } else if (res.offline) {
      toast.info("Updated locally (backend offline)");
    }
  }

  async function handleAdd(e: SubmitEvent) {
    e.preventDefault();
    const text = newFocus.trim();
    if (!text) return;
    newFocus = "";
    focusItems = [...focusItems, { text, done: false }];
    const res = await toggleOrAddFocus(text, false);
    if (res.ok) {
      daily = res.data;
      if (res.data.backlog_items) focusItems = res.data.backlog_items;
      toast.success("Added to daily backlog");
    } else if (res.offline) {
      toast.info("Added locally (backend offline)");
    } else {
      toast.error(`Save failed (${res.status})`);
    }
  }

  const reminders = $derived((daily?.reminders ?? []).slice(0, 3));
</script>

<div class="space-y-12">
  <section class="flex flex-wrap items-end justify-between gap-6 border-b hairline pb-8">
    <div class="max-w-2xl space-y-2.5">
      <div class="flex items-center gap-3 text-xs text-[var(--muted)]">
        <span>Desk</span>
        {#if daily?.date}
          <span class="font-code">{daily.date}</span>
        {/if}
      </div>
      <h1 class="font-editorial text-4xl font-normal leading-tight">
        A quiet desk for engineering, writing, and local craft.
      </h1>
      <p class="text-sm leading-relaxed text-[var(--muted)]">
        Plain Markdown in ~/StudioVault with a rebuildable SQLite FTS5 index. Agents draft over MCP;
        you approve every consequential action.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <Button disabled={seeding} onclick={() => void handleSeedDemo()}>
        <Sparkles class="h-3.5 w-3.5 text-[var(--accent)]" />
        <span>{seeding ? "Loading..." : "Load Demo Workspace"}</span>
      </Button>
      <Button
        variant={app.pendingCount > 0 ? "accent" : "default"}
        onclick={() => (app.approvalsOpen = true)}
      >
        <ShieldCheck class="h-3.5 w-3.5" />
        <span>Review approvals</span>
        <span class="font-code">
          <NumberFlow value={app.pendingCount} />
        </span>
      </Button>
    </div>
  </section>

  <div class="grid gap-10 md:grid-cols-[repeat(2,minmax(0,1fr))]">
    <section class="space-y-4">
      <div class="flex items-baseline justify-between gap-2">
        <h2 class="text-sm font-medium text-[var(--ink)]">Today's focus</h2>
        <a
          href={obsidianUrl("daily/backlog.md")}
          class="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
        >
          <span>Open backlog</span>
          <ArrowUpRight class="h-3 w-3" />
        </a>
      </div>

      <ul class="divide-y hairline border-t border-b hairline text-sm">
        {#each focusItems.slice(0, 5) as item (item.text)}
          <li class="py-3">
            <label class="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={item.done}
                onchange={() => void handleToggle(item)}
                class="mt-1 accent-[var(--accent)] cursor-pointer"
              />
              <span
                class={item.done ? "line-through text-[var(--muted)]" : "text-[var(--ink)]"}
              >
                {item.text}
              </span>
            </label>
          </li>
        {/each}
      </ul>

      <form onsubmit={(e) => void handleAdd(e)} class="flex gap-2">
        <input
          type="text"
          bind:value={newFocus}
          placeholder="Quick-capture a focus item..."
          aria-label="Add focus item"
          class="flex-1 rounded-sm border hairline px-3 py-1.5 text-xs focus:outline-none"
          style="background: var(--surface); color: var(--ink);"
        />
        <Button type="submit" size="sm">
          <Plus class="h-3.5 w-3.5" />
          <span>Add</span>
        </Button>
      </form>
    </section>

    <section class="space-y-6">
      <div class="space-y-3">
        <div class="flex items-baseline justify-between">
          <h2 class="text-sm font-medium text-[var(--ink)]">Unwind with Kiroku</h2>
          <span class="font-code text-[11px] text-[var(--muted)]">library.db</span>
        </div>

        {#if kiroku?.available && kiroku.items.length > 0}
          <ul class="divide-y hairline border-t border-b hairline">
            {#each kiroku.items.slice(0, 5) as item (item.title)}
              <li class="flex items-baseline justify-between gap-3 py-3">
                <span class="font-editorial text-lg leading-snug">{item.title}</span>
                <div class="flex shrink-0 items-center gap-2">
                  <Badge variant="muted">{item.media_type}</Badge>
                  {#if item.progress}
                    <span class="font-code text-[11px] text-[var(--muted)]">{item.progress}</span>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="border-t border-b hairline py-4 text-sm text-[var(--muted)]">
            {offline
              ? "Start taku-backend to read your active Kiroku watchlist."
              : "No active watching or reading items in Kiroku."}
          </p>
        {/if}
      </div>

      {#if reminders.length > 0}
        <div class="space-y-3">
          <h2 class="text-sm font-medium text-[var(--ink)]">Apple Reminders</h2>
          <ul class="divide-y hairline border-t border-b hairline text-sm text-[var(--muted)]">
            {#each reminders as rem (rem)}
              <li class="py-2.5">{rem}</li>
            {/each}
          </ul>
        </div>
      {/if}
    </section>
  </div>
</div>
