import { describe, expect, test } from "bun:test";
import { loadNavPrefs, reorderList, saveNavPrefs, toggleInList } from "./nav-prefs";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe("nav preferences helpers", () => {
  test("reorderList moves items cleanly and guards out-of-bounds", () => {
    expect(reorderList(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(reorderList(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(reorderList(["a", "b", "c"], -1, 1)).toEqual(["a", "b", "c"]);
  });

  test("toggleInList adds and removes items", () => {
    expect(toggleInList(["create"], "create")).toEqual([]);
    expect(toggleInList(["create"], "workspace")).toEqual(["create", "workspace"]);
  });

  test("loadNavPrefs/saveNavPrefs round-trips and keeps locked rooms visible", () => {
    const store = createMemoryStorage();
    saveNavPrefs(
      {
        collapsedGroups: ["create"],
        hiddenRooms: ["/media", "/", "/settings"],
        roomOrder: ["/radar", "/"],
      },
      store,
    );
    const loaded = loadNavPrefs(store);
    expect(loaded.collapsedGroups).toEqual(["create"]);
    expect(loaded.hiddenRooms).toEqual(["/media"]);
    expect(loaded.roomOrder[0]).toBe("/radar");
    expect(loaded.roomOrder).toContain("/settings");
  });
});
