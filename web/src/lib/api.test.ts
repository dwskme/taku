import { describe, expect, test } from "bun:test";
import { buildProjectDraft, fetchHealth, fetchProjects, scanRadar, searchVault } from "./api";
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

  test("buildProjectDraft generates valid YAML frontmatter draft", () => {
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
    expect(parsed.frontmatter.platform).toBe("linkedin");
    expect(parsed.body).toContain("Stack: TypeScript · SQLite");
    expect(parsed.body).toContain("Latest tag: v0.4.0");
    expect(parsed.body).toContain("Recent commit: a1b2c3d add sqlite export");
  });
});
