import { describe, expect, test } from "bun:test";
import {
  approveItem,
  buildProjectDraft,
  contentRecordToMarkdown,
  createDecision,
  createSerialQueue,
  createStoryboard,
  fetchApprovals,
  fetchContent,
  fetchDaily,
  fetchDecisions,
  fetchHealth,
  fetchJobs,
  fetchKiroku,
  fetchMedia,
  fetchProjects,
  fetchToolsStatus,
  formatCopyBundle,
  mediaFileUrl,
  mediaFileUrlFromPath,
  queuePublishSite,
  rejectItem,
  renderVisual,
  saveContent,
  scanRadar,
  searchVault,
  seedDemoWorkspace,
  slugifyTitle,
  toggleOrAddFocus,
  triggerHook,
} from "./api";
import { obsidianUrl } from "./obsidian";
import { parseFrontmatter } from "./preview";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("taku api client", () => {
  test("fetchHealth parses backend health payload", async () => {
    const res = await fetchHealth(async (url) => {
      expect(url).toBe("/api/health");
      return jsonResponse({
        ok: true,
        engine: "blood",
        vault_path: "/Users/me/StudioVault",
        pending_approvals: 2,
      });
    });
    expect(res).toEqual({
      ok: true,
      data: {
        ok: true,
        engine: "blood",
        vault_path: "/Users/me/StudioVault",
        pending_approvals: 2,
      },
    });
  });

  test("returns offline on network failure or Vite proxy 502/500 HTML", async () => {
    const netErr = await fetchProjects(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(netErr).toEqual({ ok: false, offline: true });

    const proxyErr = await scanRadar(async () => new Response("Bad Gateway", { status: 502 }));
    expect(proxyErr).toEqual({ ok: false, offline: true });

    const vite500 = await fetchHealth(async () => new Response("", { status: 500 }));
    expect(vite500).toEqual({ ok: false, offline: true });
  });

  test("searchVault encodes query and parses SearchResponse", async () => {
    const res = await searchVault("local first", async (url, init) => {
      expect(url).toBe("/api/search?q=local%20first");
      expect(init?.method).toBe("GET");
      return jsonResponse({
        query: "local first",
        hits: [
          {
            id: "projects/taku.md",
            kind: "project",
            path: "projects/taku.md",
            title: "Taku",
            status: "active",
            snippet: "Local-first studio engine",
            rank: -1.2,
          },
        ],
      });
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.hits).toHaveLength(1);
      expect(res.data.hits[0].title).toBe("Taku");
    }
  });

  test("content helpers build expected URLs and methods", async () => {
    const listRes = await fetchContent("linkedin", "draft", async (url, init) => {
      expect(url).toBe("/api/content?platform=linkedin&status=draft");
      expect(init?.method).toBe("GET");
      return jsonResponse([]);
    });
    expect(listRes).toEqual({ ok: true, data: [] });

    const createRes = await saveContent(
      {
        slug: "taku-beta",
        title: "Taku Beta",
        platform: "linkedin",
        status: "draft",
        project: "taku",
        body: "Hello vault.",
      },
      async (url, init) => {
        expect(url).toBe("/api/content");
        expect(init?.method).toBe("POST");
        return jsonResponse({
          id: "linkedin/taku-beta",
          slug: "taku-beta",
          title: "Taku Beta",
          platform: "linkedin",
          status: "draft",
          body: "Hello vault.",
        });
      },
    );
    expect(createRes.ok).toBe(true);

    const updateRes = await saveContent(
      {
        id: "linkedin/taku-beta",
        slug: "taku-beta",
        title: "Taku Beta",
        platform: "linkedin",
        status: "draft",
        body: "Updated.",
      },
      async (url, init) => {
        expect(url).toBe("/api/content/linkedin%2Ftaku-beta");
        expect(init?.method).toBe("PUT");
        return jsonResponse({
          id: "linkedin/taku-beta",
          slug: "taku-beta",
          title: "Taku Beta",
          platform: "linkedin",
          status: "draft",
          body: "Updated.",
        });
      },
    );
    expect(updateRes.ok).toBe(true);

    const pubRes = await queuePublishSite("blog/taku-beta", async (url, init) => {
      expect(url).toBe("/api/content/blog%2Ftaku-beta/publish-site");
      expect(init?.method).toBe("POST");
      return jsonResponse({ status: "pending_approval", approval_id: 7 });
    });
    expect(pubRes).toEqual({ ok: true, data: { status: "pending_approval", approval_id: 7 } });
  });

  test("approval, daily, and kiroku endpoints parse cleanly", async () => {
    const approvals = await fetchApprovals(async (url) => {
      expect(url).toBe("/api/approvals");
      return jsonResponse([
        {
          id: 7,
          action: "publish_site",
          target_path: "src/content/articles/taku-beta.mdx",
          requested_by: "studio",
          status: "pending",
        },
      ]);
    });
    expect(approvals.ok).toBe(true);
    if (approvals.ok) {
      expect(approvals.data[0].target_path).toBe("src/content/articles/taku-beta.mdx");
    }

    const approved = await approveItem(7, async (url, init) => {
      expect(url).toBe("/api/approvals/7/approve");
      expect(init?.method).toBe("POST");
      return jsonResponse({ id: 7, action: "publish_site", status: "approved" });
    });
    expect(approved.ok).toBe(true);

    const rejected = await rejectItem(8, async (url, init) => {
      expect(url).toBe("/api/approvals/8/reject");
      expect(init?.method).toBe("POST");
      return jsonResponse({ id: 8, action: "publish_site", status: "rejected" });
    });
    expect(rejected.ok).toBe(true);

    const daily = await fetchDaily(async (url) => {
      expect(url).toBe("/api/daily");
      return jsonResponse({
        date: "2026-12-30",
        backlog: ["Ship Beta 0.5"],
        reminders: [],
        kiroku_count: 2,
        pending_approvals: 1,
      });
    });
    expect(daily.ok).toBe(true);

    const kiroku = await fetchKiroku(async (url) => {
      expect(url).toBe("/api/kiroku");
      return jsonResponse({
        available: true,
        items: [{ title: "Severance", media_type: "tv", status: "watching", progress: "S2E4" }],
      });
    });
    expect(kiroku.ok).toBe(true);
  });

  test("buildProjectDraft, contentRecordToMarkdown, and formatCopyBundle work cleanly", () => {
    const md = buildProjectDraft({
      slug: "kiroku",
      name: "Kiroku",
      summary: "Local-first media tracker with MCP bridge.",
      tech: ["TypeScript", "SQLite"],
      latest_tag: "v0.4.0",
      recent_commits: ["a1b2c3d add sqlite export"],
    });
    const parsed = parseFrontmatter(md);
    expect(parsed.errors).toEqual([]);
    expect(parsed.frontmatter.title).toBe("Kiroku");
    expect(parsed.frontmatter.project).toBe("kiroku");
    expect(parsed.body).toContain("Stack: TypeScript · SQLite");

    expect(slugifyTitle("Why Taku splits vault!")).toBe("why-taku-splits-vault");
    expect(formatCopyBundle("x", "T", "a\n\nb", ["First", "Second"])).toBe(
      "1/2 First\n\n2/2 Second",
    );
    expect(formatCopyBundle("reddit", "Show-off", "Body text", [])).toBe("Show-off\n\nBody text");

    const rebuilt = contentRecordToMarkdown({
      id: "linkedin/note",
      slug: "note",
      title: "Note",
      platform: "linkedin",
      status: "draft",
      body: "Body",
    });
    expect(parseFrontmatter(rebuilt).errors).toEqual([]);
  });

  test("Wave 2 labs and webhook endpoints parse cleanly", async () => {
    const tools = await fetchToolsStatus(async (url) => {
      expect(url).toBe("/api/tools/status");
      return jsonResponse([{ name: "d2", category: "visual", installed: true, path: "/opt/d2" }]);
    });
    expect(tools.ok).toBe(true);

    const decs = await fetchDecisions(async (url) => {
      expect(url).toBe("/api/decisions");
      return jsonResponse([]);
    });
    expect(decs).toEqual({ ok: true, data: [] });

    const createdDec = await createDecision(
      { title: "Use D2", project: "taku", chosen: "d2", body: "Zero Chromium." },
      async (url, init) => {
        expect(url).toBe("/api/decisions");
        expect(init?.method).toBe("POST");
        return jsonResponse({
          slug: "use-d2",
          title: "Use D2",
          date: "2026-12-30",
          status: "accepted",
          project: "taku",
          chosen: "d2",
          body: "Zero Chromium.",
          path: "decisions/use-d2.md",
        });
      },
    );
    expect(createdDec.ok).toBe(true);

    const rendered = await renderVisual(
      { tool: "d2", project: "taku", name: "arch", source: "a -> b" },
      async (url, init) => {
        expect(url).toBe("/api/visual/render");
        expect(init?.method).toBe("POST");
        return jsonResponse({
          status: "saved_source_only",
          source_path: "media/taku/arch.d2",
          output_path: "",
          note: "d2 not installed",
        });
      },
    );
    expect(rendered.ok).toBe(true);

    const media = await fetchMedia(async (url) => {
      expect(url).toBe("/api/media");
      return jsonResponse([
        { project: "taku", filename: "arch.d2", kind: "diagram", path: "media/taku/arch.d2" },
      ]);
    });
    expect(media.ok).toBe(true);

    const story = await createStoryboard(
      { project: "taku", title: "Demo", hook: "Fast local studio", demo_steps: ["Scan", "Draft"] },
      async (url, init) => {
        expect(url).toBe("/api/media/storyboard");
        expect(init?.method).toBe("POST");
        return jsonResponse({
          storyboard_path: "media/taku/storyboard.md",
          tape_path: "media/taku/demo.tape",
        });
      },
    );
    expect(story.ok).toBe(true);

    const job = await triggerHook("demo-render", async (url, init) => {
      expect(url).toBe("/api/hooks/demo-render");
      expect(init?.method).toBe("POST");
      return jsonResponse({
        id: 1,
        job_name: "demo-render",
        status: "triggered",
        log_tail: "ok",
        started_at: "2026-12-30T00:00:00Z",
        finished_at: "",
      });
    });
    expect(job.ok).toBe(true);

    const jobs = await fetchJobs(async (url) => {
      expect(url).toBe("/api/jobs");
      return jsonResponse([]);
    });
    expect(jobs).toEqual({ ok: true, data: [] });
  });

  test("v0.6.0-beta focus, media URL, and obsidian helpers work cleanly", async () => {
    const focusRes = await toggleOrAddFocus("Ship v0.6.0-beta", true, async (url, init) => {
      expect(url).toBe("/api/daily/focus");
      expect(init?.method).toBe("POST");
      expect(init?.body).toBe(JSON.stringify({ text: "Ship v0.6.0-beta", toggle: true }));
      return jsonResponse({
        date: "2026-12-30",
        backlog: ["Ship v0.6.0-beta"],
        backlog_items: [{ text: "Ship v0.6.0-beta", done: true }],
        reminders: [],
        kiroku_count: 1,
        pending_approvals: 0,
      });
    });
    expect(focusRes.ok).toBe(true);
    if (focusRes.ok) {
      expect(focusRes.data.backlog_items?.[0]).toEqual({ text: "Ship v0.6.0-beta", done: true });
    }

    expect(mediaFileUrl("taku", "arch.svg")).toBe("/api/media/file/taku/arch.svg");
    expect(mediaFileUrlFromPath("media/taku/arch.svg")).toBe("/api/media/file/taku/arch.svg");
    expect(obsidianUrl()).toBe("obsidian://open?vault=StudioVault");
    expect(obsidianUrl("daily/backlog.md")).toBe(
      "obsidian://open?vault=StudioVault&file=daily%2Fbacklog.md",
    );

    const seedRes = await seedDemoWorkspace(async (url, init) => {
      expect(url).toBe("/api/demo/seed");
      expect(init?.method).toBe("POST");
      return jsonResponse({ ok: true, seeded: 8 });
    });
    expect(seedRes).toEqual({ ok: true, data: { ok: true, seeded: 8 } });
  });

  test("AbortError returns aborted:true instead of offline:true, and createSerialQueue runs FIFO", async () => {
    const aborted = await fetchHealth(async () => {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    });
    expect(aborted.ok).toBe(false);
    if (!aborted.ok && !aborted.offline) {
      expect(aborted.aborted).toBe(true);
      expect(aborted.status).toBe(0);
    } else {
      throw new Error("Expected aborted result");
    }

    const q = createSerialQueue();
    const order: string[] = [];
    await Promise.all([
      q.enqueue(async () => {
        await Bun.sleep(15);
        order.push("first");
      }),
      q
        .enqueue(async () => {
          order.push("second-fail");
          throw new Error("boom");
        })
        .catch(() => undefined),
      q.enqueue(async () => {
        order.push("third");
      }),
    ]);
    expect(order).toEqual(["first", "second-fail", "third"]);
  });

  test("Phase 2-5 api helpers never emit double /api/api/ prefixes", () => {
    const src = Bun.file(`${import.meta.dir}/api.ts`);
    return src.text().then((text) => {
      const idx = text.indexOf("export interface TonePreset");
      expect(idx).toBeGreaterThan(0);
      const tail = text.slice(idx);
      expect(tail).not.toMatch(/["`]\/api\//);
      expect(text).toContain('path.startsWith("/api/") ? path.slice(4) : path');
    });
  });
});
