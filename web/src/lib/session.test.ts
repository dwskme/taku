import { describe, expect, test } from "bun:test";
import { buildProjectUrl, readTabProject, writeTabProject } from "./session";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe("per-tab project session isolation", () => {
  test("two tabs stay isolated with separate sessionStorage instances", () => {
    const tabA = createMemoryStorage();
    const tabB = createMemoryStorage();

    writeTabProject("project-a", tabA);
    writeTabProject("project-b", tabB);

    expect(readTabProject("", tabA)).toBe("project-a");
    expect(readTabProject("", tabB)).toBe("project-b");
  });

  test("fresh untagged tab starts unscoped", () => {
    const freshTab = createMemoryStorage();
    expect(readTabProject("", freshTab)).toBe("");
  });

  test("URL ?project= overrides sessionStorage", () => {
    const tab = createMemoryStorage();
    writeTabProject("old-project", tab);
    expect(readTabProject("?project=kiroku", tab)).toBe("kiroku");
  });

  test("buildProjectUrl preserves other query params and strips cleared project", () => {
    expect(buildProjectUrl("/studio", "?tab=blog", "taku")).toBe("/studio?tab=blog&project=taku");
    expect(buildProjectUrl("/studio", "?tab=blog&project=taku", "")).toBe("/studio?tab=blog");
    expect(buildProjectUrl("/desk", "", "")).toBe("/desk");
  });
});
