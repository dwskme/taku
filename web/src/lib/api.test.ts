import { describe, expect, test } from "bun:test";
import {
  approveItem,
  buildProjectDraft,
  contentRecordToMarkdown,
  fetchApprovals,
  fetchContent,
  fetchDaily,
  fetchHealth,
  fetchKiroku,
  fetchProjects,
  formatCopyBundle,
  queuePublishSite,
  rejectItem,
  saveContent,
  scanRadar,
  searchVault,
  slugifyTitle,
} from "./api";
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
});
