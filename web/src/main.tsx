import { render } from "@solidjs/web";
import { createEffect, createSignal, onCleanup } from "solid-js";
import { MarkdownEditor } from "./components/MarkdownEditor";
import { Shell } from "./components/Shell";
import {
  type ApprovalItem,
  type ContentPlatform,
  type ContentRecord,
  type DailyBrief,
  type KirokuResponse,
  type RadarRepo,
  type SearchHit,
  approveItem,
  buildProjectDraft,
  contentRecordToMarkdown,
  fetchApprovals,
  fetchContent,
  fetchDaily,
  fetchKiroku,
  fetchProjects,
  formatCopyBundle,
  queuePublishSite,
  rejectItem,
  repoDisplayName,
  repoLatestCommit,
  saveContent,
  scanRadar,
  searchVault,
  slugifyTitle,
} from "./lib/api";
import { lintLinkedIn, parseFrontmatter, splitXThread } from "./lib/preview";
import { navigate, pathname } from "./lib/router";
import "./styles/app.css";

const SAMPLE_DRAFT = `---
title: "Why Taku splits engine from Obsidian vault"
platform: "linkedin"
status: "draft"
project: "taku"
---

Most personal AI studios trap your notes inside a proprietary database.

Taku keeps every draft, project card, and daily note as plain Markdown + YAML in ~/StudioVault. SQLite FTS5 is just a rebuildable index.

Honest limit: you still approve every publish by hand. Zero ban risk, zero surprise posts.

How do you keep your drafts portable across tools?`;

const NEW_DRAFT_TEMPLATE = `---
title: "Untitled draft"
platform: "linkedin"
status: "draft"
project: ""
---

Write the concrete problem first, then the honest trade-off.`;

const STARTER_FOCUS = [
  "Review Blood backend contracts and FTS5 index",
  "Draft next OSS launch post inside Studio",
  "Scan local repositories in Project Radar",
];

const [studioDraft, setStudioDraft] = createSignal(SAMPLE_DRAFT);
const [activeDraftId, setActiveDraftId] = createSignal<string | undefined>(undefined);

const STARTER_REPOS: RadarRepo[] = [
  {
    slug: "kiroku",
    name: "Kiroku",
    tech: ["TypeScript", "SQLite", "MCP"],
    latest_commit: "local-first media tracker",
    summary: "Local-first media tracker + MCP",
  },
  {
    slug: "kept",
    name: "Kept",
    tech: ["Python", "Ollama", "MLX"],
    latest_commit: "offline archive",
    summary: "Offline Ollama + MLX Whisper archive",
  },
  {
    slug: "lumenfilm",
    name: "LumenFilm",
    tech: ["Swift", "Metal"],
    latest_commit: "color science pipeline",
    summary: "Physically based film looks",
  },
  {
    slug: "taku",
    name: "Taku",
    tech: ["Solid 2.0", "Blood", "SQLite"],
    latest_tag: "v0.3.0",
    latest_commit: "Phase 3 Project Radar + FTS5 search",
    summary: "Solid 2.0 + Markdown + MCP studio engine",
  },
];

function openStudioWithRepo(repo: RadarRepo): void {
  setActiveDraftId(undefined);
  setStudioDraft(buildProjectDraft(repo));
  navigate("/studio");
}

function normalizePlatform(value: unknown): ContentPlatform {
  if (value === "x" || value === "reddit" || value === "blog") return value;
  return "linkedin";
}

function DeskPage() {
  const [daily, setDaily] = createSignal<DailyBrief | null>(null);
  const [kiroku, setKiroku] = createSignal<KirokuResponse | null>(null);
  const [approvals, setApprovals] = createSignal<ApprovalItem[]>([]);
  const [offline, setOffline] = createSignal(false);
  const [approvalNote, setApprovalNote] = createSignal("");
  const [busyApproval, setBusyApproval] = createSignal<string | number | null>(null);

  const loadDesk = async () => {
    const [dailyRes, kirokuRes, approvalsRes] = await Promise.all([
      fetchDaily(),
      fetchKiroku(),
      fetchApprovals(),
    ]);

    const allOffline =
      !dailyRes.ok &&
      dailyRes.offline &&
      !kirokuRes.ok &&
      kirokuRes.offline &&
      !approvalsRes.ok &&
      approvalsRes.offline;
    setOffline(allOffline);

    if (dailyRes.ok) setDaily(dailyRes.data);
    if (kirokuRes.ok) setKiroku(kirokuRes.data);
    if (approvalsRes.ok) setApprovals(approvalsRes.data);
  };

  createEffect(
    () => true,
    () => {
      void loadDesk();
    },
  );

  const handleDecision = async (id: string | number, decision: "approve" | "reject") => {
    setBusyApproval(id);
    setApprovalNote("");
    const res = decision === "approve" ? await approveItem(id) : await rejectItem(id);
    setBusyApproval(null);

    if (res.ok) {
      setApprovalNote(`Approval #${id} ${res.data.status}.`);
      await loadDesk();
      return;
    }
    if (res.offline) {
      setApprovalNote("Offline · start taku-backend to process approvals.");
      return;
    }
    setApprovalNote(`Action failed (${res.status}): ${res.error}`);
  };

  const focusItems = () => {
    const list = daily()?.backlog ?? [];
    return list.length > 0 ? list.slice(0, 3) : STARTER_FOCUS;
  };
  const reminders = () => (daily()?.reminders ?? []).slice(0, 3);
  const pendingApprovals = () => approvals().filter((a) => a.status === "pending");

  return (
    <div class="space-y-10">
      <section class="border-b hairline pb-8">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            01 · Desk
          </p>
          <span class="font-code text-xs" style={{ color: "var(--muted)" }}>
            {daily()?.date ?? (offline() ? "offline · starter focus" : "local-first")}
          </span>
        </div>
        <h1 class="font-editorial mt-2 text-4xl font-normal tracking-tight">
          A quiet desk for engineering, writing, and local craft.
        </h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
          Plain Markdown + YAML in <span class="font-code">~/StudioVault</span>. Rebuildable SQLite
          FTS5 index. Agents draft over MCP; you approve every consequential action.
        </p>
      </section>

      <div class="grid gap-10 md:grid-cols-2">
        <section class="space-y-5">
          <div>
            <h2
              class="font-code text-xs uppercase tracking-widest"
              style={{ color: "var(--muted)" }}
            >
              Today · Max 3 Focus
            </h2>
            <ul class="mt-4 divide-y hairline border-t border-b hairline text-sm">
              {focusItems().map((item) => (
                <li class="py-3">{item}</li>
              ))}
            </ul>
          </div>

          {reminders().length > 0 && (
            <div>
              <h3
                class="font-code text-xs uppercase tracking-widest"
                style={{ color: "var(--muted)" }}
              >
                Apple Reminders
              </h3>
              <ul class="mt-3 divide-y hairline border-t border-b hairline text-sm">
                {reminders().map((rem) => (
                  <li class="py-2.5" style={{ color: "var(--muted)" }}>
                    {rem}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section class="space-y-4">
          <div class="flex items-baseline justify-between">
            <h2
              class="font-code text-xs uppercase tracking-widest"
              style={{ color: "var(--muted)" }}
            >
              Pending Approvals ({pendingApprovals().length})
            </h2>
            {approvalNote() && (
              <span class="font-code text-[11px]" style={{ color: "var(--accent)" }}>
                {approvalNote()}
              </span>
            )}
          </div>

          {offline() ? (
            <p class="border-t border-b hairline py-4 text-sm" style={{ color: "var(--muted)" }}>
              Backend offline — start <span class="font-code">taku-backend</span> on{" "}
              <span class="font-code">127.0.0.1:4177</span> to review queued actions.
            </p>
          ) : pendingApprovals().length === 0 ? (
            <p class="border-t border-b hairline py-4 text-sm" style={{ color: "var(--muted)" }}>
              No pending approvals. External publishes always wait here for your sign-off.
            </p>
          ) : (
            <ul class="divide-y hairline border-t border-b hairline">
              {pendingApprovals().map((item) => (
                <li class="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div class="min-w-0 space-y-0.5">
                    <div class="font-code text-xs">
                      #{String(item.id)} · {item.action}
                    </div>
                    {(item.summary || item.target_path || item.target) && (
                      <div class="truncate text-sm" style={{ color: "var(--muted)" }}>
                        {item.summary || item.target_path || item.target}
                      </div>
                    )}
                  </div>
                  <div class="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={busyApproval() === item.id}
                      onClick={() => void handleDecision(item.id, "approve")}
                      class="rounded-sm border hairline px-2.5 py-1 font-code text-xs cursor-pointer disabled:opacity-50"
                      style={{ background: "var(--surface)", color: "var(--ink)" }}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyApproval() === item.id}
                      onClick={() => void handleDecision(item.id, "reject")}
                      class="rounded-sm border hairline px-2.5 py-1 font-code text-xs cursor-pointer disabled:opacity-50"
                      style={{ color: "var(--muted)" }}
                    >
                      Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section class="border-t hairline pt-6 space-y-3">
        <div class="flex items-baseline justify-between">
          <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Unwind · Kiroku
          </h2>
          <span class="font-code text-[11px]" style={{ color: "var(--muted)" }}>
            ~/.kiroku/library.db (read-only)
          </span>
        </div>
        {kiroku()?.available && (kiroku()?.items.length ?? 0) > 0 ? (
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(kiroku()?.items ?? []).slice(0, 6).map((item) => (
              <div
                class="rounded-sm border hairline px-3.5 py-2.5 space-y-1"
                style={{ background: "var(--surface)" }}
              >
                <div class="font-editorial text-base leading-snug">{item.title}</div>
                <div class="font-code text-[11px]" style={{ color: "var(--muted)" }}>
                  {item.media_type} · {item.status}
                  {item.progress ? ` · ${item.progress}` : ""}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p class="text-sm" style={{ color: "var(--muted)" }}>
            {offline()
              ? "Offline · Kiroku read-only strip appears when taku-backend is running."
              : "No active Kiroku watchlist items found."}
          </p>
        )}
      </section>
    </div>
  );
}

function RadarPage() {
  const [repos, setRepos] = createSignal<RadarRepo[]>(STARTER_REPOS);
  const [scanning, setScanning] = createSignal(false);
  const [statusLine, setStatusLine] = createSignal(
    "Starter list · click Scan Repositories to index local dev roots.",
  );

  createEffect(
    () => true,
    () => {
      let active = true;
      void fetchProjects().then((res) => {
        if (!active) return;
        if (res.ok && res.data.length > 0) {
          setRepos(
            res.data.map((p) => ({
              slug: p.slug,
              name: p.title || p.slug,
              summary: p.summary,
              tech: p.tech ?? [],
              latest_tag: p.latest_tag,
              latest_commit: p.updated ? `updated ${p.updated}` : "",
              repo_path: p.repo_path,
            })),
          );
          setStatusLine(`Online · ${res.data.length} indexed projects from vault.`);
        } else if (!res.ok && res.offline) {
          setStatusLine("Offline · showing starter list (backend not running on 127.0.0.1:4177).");
        }
      });
      onCleanup(() => {
        active = false;
      });
    },
  );

  const handleScan = async () => {
    if (scanning()) return;
    setScanning(true);
    setStatusLine("Scanning configured dev roots…");
    const res = await scanRadar();
    setScanning(false);

    if (res.ok) {
      if (res.data.repos.length > 0) {
        setRepos(res.data.repos);
        setStatusLine(`Online · scanned ${res.data.scanned} repositories.`);
      } else {
        setRepos(STARTER_REPOS);
        setStatusLine("Online · 0 repositories found in dev roots; showing starter list.");
      }
      return;
    }

    if (res.offline) {
      setStatusLine(
        "Offline · showing starter list (start taku-backend on 127.0.0.1:4177 to scan).",
      );
      return;
    }

    setStatusLine(`Scan failed (${res.status}): ${res.error}`);
  };

  return (
    <div class="space-y-8">
      <header class="flex flex-wrap items-end justify-between gap-4 border-b hairline pb-6">
        <div>
          <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            02 · Project Radar
          </p>
          <h1 class="font-editorial mt-2 text-3xl font-normal">Shallow repository overview.</h1>
          <p class="mt-2 text-sm" style={{ color: "var(--muted)" }}>
            Reads only README, manifest, recent commits, and tags — never full source trees.
          </p>
        </div>
        <button
          type="button"
          disabled={scanning()}
          onClick={() => void handleScan()}
          class="rounded-sm border hairline px-3.5 py-2 font-code text-xs transition-colors cursor-pointer disabled:opacity-50"
          style={{ background: "var(--surface)", color: "var(--ink)" }}
        >
          {scanning() ? "Scanning…" : "Scan Repositories"}
        </button>
      </header>

      <p class="font-code text-xs" style={{ color: "var(--muted)" }}>
        {statusLine()}
      </p>

      <div class="divide-y hairline border-t border-b hairline">
        {repos().map((repo) => {
          const commit = repoLatestCommit(repo);
          return (
            <div class="flex flex-col gap-3 py-5 sm:flex-row sm:items-start sm:justify-between">
              <div class="space-y-1.5 min-w-0">
                <div class="flex flex-wrap items-baseline gap-2.5">
                  <span class="font-editorial text-xl">{repoDisplayName(repo)}</span>
                  {repo.tech.map((tag) => (
                    <span
                      class="rounded-sm border hairline px-1.5 py-0.5 font-code text-[11px]"
                      style={{ color: "var(--muted)", background: "var(--surface)" }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                {(repo.latest_tag || commit) && (
                  <p class="font-code text-xs" style={{ color: "var(--muted)" }}>
                    {repo.latest_tag ? `${repo.latest_tag}${commit ? " · " : ""}` : ""}
                    {commit}
                  </p>
                )}
                {repo.summary && (
                  <p class="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                    {repo.summary}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => openStudioWithRepo(repo)}
                class="shrink-0 self-start rounded-sm border hairline px-3 py-1.5 font-code text-xs transition-colors cursor-pointer"
                style={{ background: "var(--surface)", color: "var(--ink)" }}
              >
                Draft Post →
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StudioPage() {
  const [platform, setPlatform] = createSignal<ContentPlatform>("linkedin");
  const [filter, setFilter] = createSignal<"all" | ContentPlatform>("all");
  const [drafts, setDrafts] = createSignal<ContentRecord[]>([]);
  const [vaultNote, setVaultNote] = createSignal("");
  const [actionNote, setActionNote] = createSignal("");
  const [copied, setCopied] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [queueing, setQueueing] = createSignal(false);

  const parsed = () => parseFrontmatter(studioDraft());
  const liLint = () => lintLinkedIn(parsed().body);
  const xThread = () => splitXThread(parsed().body);

  const loadDrafts = async (nextFilter: "all" | ContentPlatform) => {
    const res = await fetchContent(nextFilter === "all" ? undefined : nextFilter);
    if (res.ok) {
      setDrafts(res.data);
      setVaultNote(res.data.length === 0 ? "No saved drafts yet." : "");
      return;
    }
    if (res.offline) {
      setDrafts([]);
      setVaultNote("Offline · local editor active.");
      return;
    }
    setVaultNote(`Error (${res.status}): ${res.error}`);
  };

  createEffect(
    () => filter(),
    (currentFilter) => {
      void loadDrafts(currentFilter);
    },
  );

  const handleNewDraft = () => {
    setActiveDraftId(undefined);
    setStudioDraft(NEW_DRAFT_TEMPLATE);
    setPlatform("linkedin");
    setActionNote("Started new draft.");
  };

  const handleSelectDraft = (item: ContentRecord) => {
    setActiveDraftId(item.id);
    setStudioDraft(contentRecordToMarkdown(item));
    setPlatform(normalizePlatform(item.platform));
    setActionNote(`Loaded ${item.slug}`);
  };

  const handleSave = async (): Promise<ContentRecord | null> => {
    setSaving(true);
    setActionNote("");
    const fm = parsed().frontmatter;
    const title = String(fm.title ?? "Untitled draft").trim() || "Untitled draft";
    const fmPlatform = normalizePlatform(fm.platform ?? platform());
    const status = String(fm.status ?? "draft").trim() || "draft";
    const project = String(fm.project ?? "").trim();
    const slug = slugifyTitle(String(fm.slug ?? title));

    const res = await saveContent({
      id: activeDraftId(),
      slug,
      title,
      platform: fmPlatform,
      status,
      project,
      body: parsed().body.trim(),
    });
    setSaving(false);

    if (res.ok) {
      setActiveDraftId(res.data.id);
      setActionNote(`Saved ${res.data.path || `${res.data.platform}/${res.data.slug}.md`}`);
      await loadDrafts(filter());
      return res.data;
    }
    if (res.offline) {
      setActionNote("Offline · start taku-backend on 127.0.0.1:4177 to save to vault.");
      return null;
    }
    setActionNote(`Save failed (${res.status}): ${res.error}`);
    return null;
  };

  const handleCopyBundle = async () => {
    const title = String(parsed().frontmatter.title ?? "Untitled");
    const text = formatCopyBundle(platform(), title, parsed().body, xThread());
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setActionNote(`Copied ${platform()} bundle to clipboard.`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setActionNote("Clipboard unavailable in this browser context.");
    }
  };

  const handleQueuePublish = async () => {
    if (queueing()) return;
    setQueueing(true);
    let targetId = activeDraftId();
    if (!targetId) {
      const saved = await handleSave();
      targetId = saved?.id;
    }
    if (!targetId) {
      setQueueing(false);
      return;
    }
    const res = await queuePublishSite(targetId);
    setQueueing(false);

    if (res.ok) {
      setActionNote(
        `Queued for approval (#${String(res.data.approval_id)}) — approve on Desk to publish.`,
      );
      return;
    }
    if (res.offline) {
      setActionNote("Offline · start taku-backend to queue publish approval.");
      return;
    }
    setActionNote(`Queue failed (${res.status}): ${res.error}`);
  };

  return (
    <div class="space-y-6">
      <header class="flex flex-wrap items-end justify-between gap-4 border-b hairline pb-5">
        <div>
          <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            03 · Content Studio
          </p>
          <h1 class="font-editorial mt-2 text-3xl font-normal">Draft &amp; platform preview</h1>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving()}
            onClick={() => void handleSave()}
            class="rounded-sm border hairline px-3 py-1.5 font-code text-xs cursor-pointer disabled:opacity-50"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          >
            {saving() ? "Saving…" : "Save to Vault"}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyBundle()}
            class="rounded-sm border hairline px-3 py-1.5 font-code text-xs cursor-pointer"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          >
            {copied() ? "Copied" : "Copy Bundle"}
          </button>
          <button
            type="button"
            disabled={queueing()}
            onClick={() => void handleQueuePublish()}
            class="rounded-sm border hairline px-3 py-1.5 font-code text-xs cursor-pointer disabled:opacity-50"
            style={{ background: "var(--surface)", color: "var(--accent)" }}
          >
            {queueing() ? "Queueing…" : "Queue Publish → samirkc.dev"}
          </button>
        </div>
      </header>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <div
          class="flex gap-1 border hairline p-0.5 rounded-sm"
          style={{ background: "var(--surface)" }}
        >
          {(["linkedin", "x", "reddit", "blog"] as const).map((tab) => (
            <button
              type="button"
              onClick={() => setPlatform(tab)}
              class="px-3 py-1 font-code text-xs uppercase cursor-pointer rounded-sm transition-colors"
              style={{
                background: platform() === tab ? "var(--surface-raised)" : "transparent",
                color: platform() === tab ? "var(--ink)" : "var(--muted)",
              }}
            >
              {tab}
            </button>
          ))}
        </div>
        {actionNote() && (
          <span class="font-code text-xs" style={{ color: "var(--muted)" }}>
            {actionNote()}
          </span>
        )}
      </div>

      <div class="grid gap-6 lg:grid-cols-[210px_1fr_1fr]">
        <aside
          class="flex flex-col rounded-sm border hairline p-3.5 space-y-3"
          style={{ background: "var(--surface)" }}
        >
          <div class="flex items-center justify-between">
            <span
              class="font-code text-[11px] uppercase tracking-wider"
              style={{ color: "var(--muted)" }}
            >
              Vault Drafts
            </span>
            <button
              type="button"
              onClick={handleNewDraft}
              class="font-code text-[11px] cursor-pointer"
              style={{ color: "var(--accent)" }}
            >
              + New Draft
            </button>
          </div>

          <div class="flex flex-wrap gap-1">
            {(["all", "linkedin", "x", "reddit", "blog"] as const).map((tab) => (
              <button
                type="button"
                onClick={() => setFilter(tab)}
                class="rounded-sm px-1.5 py-0.5 font-code text-[10px] uppercase cursor-pointer"
                style={{
                  background: filter() === tab ? "var(--surface-raised)" : "transparent",
                  color: filter() === tab ? "var(--ink)" : "var(--muted)",
                }}
              >
                {tab}
              </button>
            ))}
          </div>

          {drafts().length > 0 ? (
            <ul class="divide-y hairline border-t hairline text-xs">
              {drafts().map((item) => (
                <li>
                  <button
                    type="button"
                    onClick={() => handleSelectDraft(item)}
                    class="w-full py-2 text-left cursor-pointer transition-colors"
                    style={{
                      color: activeDraftId() === item.id ? "var(--ink)" : "var(--muted)",
                    }}
                  >
                    <div class="truncate font-medium">{item.title || item.slug}</div>
                    <div class="font-code text-[10px]" style={{ color: "var(--muted)" }}>
                      {item.platform} · {item.status}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p
              class="border-t hairline pt-2 font-code text-[11px]"
              style={{ color: "var(--muted)" }}
            >
              {vaultNote() || "No drafts."}
            </p>
          )}
        </aside>

        <div
          class="flex flex-col rounded-sm border hairline overflow-hidden"
          style={{ background: "var(--surface)" }}
        >
          <div
            class="flex flex-wrap gap-3 border-b hairline px-4 py-2 font-code text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span>title: {String(parsed().frontmatter.title ?? "—")}</span>
            <span>status: {String(parsed().frontmatter.status ?? "draft")}</span>
            <span>project: {String(parsed().frontmatter.project ?? "—")}</span>
          </div>
          <div class="flex-1">
            <MarkdownEditor value={studioDraft()} onChange={setStudioDraft} />
          </div>
        </div>

        <div
          class="flex flex-col gap-4 rounded-sm border hairline p-6"
          style={{ background: "var(--surface)" }}
        >
          <div
            class="flex items-center justify-between font-code text-xs"
            style={{ color: "var(--muted)" }}
          >
            <span class="uppercase">{platform()} preview</span>
            <span>{liLint().chars} chars</span>
          </div>

          {platform() === "linkedin" && (
            <div class="space-y-3 text-sm leading-relaxed whitespace-pre-wrap">
              <p>{parsed().body.trim().slice(0, liLint().foldIndex)}</p>
              {liLint().overFold && (
                <div class="border-t border-dashed hairline pt-2">
                  <span class="font-code text-[11px]" style={{ color: "var(--accent)" }}>
                    … see more fold (210 chars)
                  </span>
                  <p class="mt-2" style={{ color: "var(--muted)" }}>
                    {parsed().body.trim().slice(liLint().foldIndex)}
                  </p>
                </div>
              )}
              {liLint().warnings.length > 0 && (
                <ul
                  class="border-t hairline pt-2 font-code text-[11px]"
                  style={{ color: "var(--accent)" }}
                >
                  {liLint().warnings.map((w) => (
                    <li>! {w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {platform() === "x" && (
            <ol class="space-y-3 text-sm leading-relaxed">
              {xThread().map((tweet, idx) => (
                <li class="border hairline rounded-sm p-3" style={{ background: "var(--bg)" }}>
                  <div class="mb-1 font-code text-[10px]" style={{ color: "var(--muted)" }}>
                    {idx + 1}/{xThread().length} · {tweet.length}/280
                  </div>
                  {tweet}
                </li>
              ))}
            </ol>
          )}

          {platform() === "reddit" && (
            <div class="space-y-2 text-sm leading-relaxed">
              <div class="font-medium text-base">
                {String(parsed().frontmatter.title ?? "Untitled Show-off")}
              </div>
              <p class="whitespace-pre-wrap" style={{ color: "var(--muted)" }}>
                {parsed().body.trim()}
              </p>
            </div>
          )}

          {platform() === "blog" && (
            <article class="space-y-3 text-sm leading-relaxed">
              <h2 class="font-editorial text-2xl font-normal">
                {String(parsed().frontmatter.title ?? "Untitled Article")}
              </h2>
              <p class="whitespace-pre-wrap" style={{ color: "var(--muted)" }}>
                {parsed().body.trim()}
              </p>
            </article>
          )}
        </div>
      </div>
    </div>
  );
}

function LibraryPage() {
  const [query, setQuery] = createSignal("");
  const [hits, setHits] = createSignal<SearchHit[]>([]);
  const [searching, setSearching] = createSignal(false);
  const [statusLine, setStatusLine] = createSignal("");

  const handleSearch = async (e: Event) => {
    e.preventDefault();
    const q = query().trim();
    if (!q) {
      setHits([]);
      setStatusLine("");
      return;
    }
    setSearching(true);
    setStatusLine("Searching vault FTS5 index…");
    const res = await searchVault(q);
    setSearching(false);

    if (res.ok) {
      setHits(res.data.hits);
      setStatusLine(
        `${res.data.hits.length} result${res.data.hits.length === 1 ? "" : "s"} for “${res.data.query}”.`,
      );
      return;
    }

    setHits([]);
    if (res.offline) {
      setStatusLine("Offline · start taku-backend on 127.0.0.1:4177 for live FTS5 search.");
      return;
    }
    setStatusLine(`Search error (${res.status}): ${res.error}`);
  };

  return (
    <div class="space-y-8">
      <header class="border-b hairline pb-6">
        <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          04 · Knowledge Library
        </p>
        <h1 class="font-editorial mt-2 text-3xl font-normal">
          Lightweight link &amp; reference archive.
        </h1>
        <p class="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          Stored as Markdown notes in ~/StudioVault/library/ and indexed via SQLite FTS5 + qmd.
        </p>
      </header>

      <section class="space-y-4">
        <form onSubmit={(e) => void handleSearch(e)} class="flex gap-2">
          <input
            type="search"
            value={query()}
            onInput={(e) => setQuery(e.currentTarget.value)}
            placeholder="Search vault notes (FTS5)…"
            aria-label="Search vault notes"
            class="flex-1 rounded-sm border hairline px-3 py-2 font-code text-xs focus:outline-none"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          />
          <button
            type="submit"
            disabled={searching()}
            class="rounded-sm border hairline px-3.5 py-2 font-code text-xs cursor-pointer disabled:opacity-50"
            style={{ background: "var(--surface)", color: "var(--ink)" }}
          >
            {searching() ? "Searching…" : "Search"}
          </button>
          {query() && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setHits([]);
                setStatusLine("");
              }}
              class="rounded-sm border hairline px-2.5 py-2 font-code text-xs cursor-pointer"
              style={{ color: "var(--muted)" }}
            >
              Clear
            </button>
          )}
        </form>

        {statusLine() && (
          <p class="font-code text-xs" style={{ color: "var(--muted)" }}>
            {statusLine()}
          </p>
        )}

        {hits().length > 0 && (
          <ul class="divide-y hairline border-t border-b hairline">
            {hits().map((hit) => (
              <li class="space-y-1 py-4">
                <div class="flex flex-wrap items-baseline justify-between gap-2">
                  <span class="font-editorial text-lg">{hit.title || hit.path}</span>
                  <span class="font-code text-[11px]" style={{ color: "var(--muted)" }}>
                    {hit.kind} · {hit.path}
                    {hit.status ? ` · ${hit.status}` : ""}
                  </span>
                </div>
                {hit.snippet && (
                  <p class="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                    {hit.snippet}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="space-y-3">
        <h2 class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          Archive Notes
        </h2>
        <ul class="divide-y hairline border-t border-b hairline text-sm">
          <li class="py-3">Preserve original URLs and track dead links</li>
          <li class="py-3">Optional read-only bridge to Kept for saved social posts</li>
          <li class="py-3">Zero bulk video downloads</li>
        </ul>
      </section>
    </div>
  );
}

function SimpleModulePage(props: {
  code: string;
  title: string;
  subtitle: string;
  items: string[];
}) {
  return (
    <div class="space-y-8">
      <header class="border-b hairline pb-6">
        <p class="font-code text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
          {props.code}
        </p>
        <h1 class="font-editorial mt-2 text-3xl font-normal">{props.title}</h1>
        <p class="mt-2 text-sm" style={{ color: "var(--muted)" }}>
          {props.subtitle}
        </p>
      </header>
      <ul class="divide-y hairline border-t border-b hairline text-sm">
        {props.items.map((item) => (
          <li class="py-3">{item}</li>
        ))}
      </ul>
    </div>
  );
}

function App() {
  const view = () => {
    switch (pathname()) {
      case "/radar":
        return <RadarPage />;
      case "/studio":
        return <StudioPage />;
      case "/library":
        return <LibraryPage />;
      case "/visual":
        return (
          <SimpleModulePage
            code="05 · Visual Lab"
            title="Editorial graphics, diagrams & design decisions."
            subtitle="Powered by lightweight native CLIs — zero Chromium overhead."
            items={[
              "Takumi — Rust HTML/CSS → PNG/WebP/SVG cards",
              "Typst — multi-page LinkedIn PDF/PNG carousels",
              "D2 --sketch — hand-drawn architecture SVGs",
              "Charmbracelet Freeze — syntax-highlighted code snippets",
            ]}
          />
        );
      case "/media":
        return (
          <SimpleModulePage
            code="07 · Offline Media Lab"
            title="Repeatable 45–60s product showcase videos."
            subtitle="100% offline Apple Silicon pipeline (~0 MB idle RAM)."
            items={[
              "Capture: Cap (GUI demos) + Charmbracelet VHS (.tape CLI demos)",
              "Voiceover: Kokoro-82M (fast narration) / chatterbox-mlx (voice clone)",
              "Captions & QC: Parakeet-MLX (<500ms STT)",
              "Assembly: FFmpeg + Dagu YAML workflow runner",
            ]}
          />
        );
      default:
        return <DeskPage />;
    }
  };

  return <Shell>{view()}</Shell>;
}

const root = document.getElementById("root");
if (root) {
  render(() => <App />, root);
}
