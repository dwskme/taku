export type NavGroupId = "workspace" | "create" | "system";

export interface NavPrefs {
  collapsedGroups: string[];
  hiddenRooms: string[];
  roomOrder: string[];
}

export const NAV_PREFS_KEY = "taku-nav-prefs";

export const DEFAULT_ROOM_ORDER = [
  "/",
  "/radar",
  "/board",
  "/studio",
  "/library",
  "/visual",
  "/media",
  "/settings",
] as const;

export const LOCKED_ROOMS = new Set<string>(["/", "/settings"]);

export function defaultNavPrefs(): NavPrefs {
  return {
    collapsedGroups: [],
    hiddenRooms: [],
    roomOrder: [...DEFAULT_ROOM_ORDER],
  };
}

export function loadNavPrefs(storage?: Pick<Storage, "getItem"> | null): NavPrefs {
  const base = defaultNavPrefs();
  if (!storage) return base;
  try {
    const raw = storage.getItem(NAV_PREFS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<NavPrefs>;
    return {
      collapsedGroups: Array.isArray(parsed.collapsedGroups)
        ? parsed.collapsedGroups.filter((x): x is string => typeof x === "string")
        : [],
      hiddenRooms: Array.isArray(parsed.hiddenRooms)
        ? parsed.hiddenRooms.filter(
            (x): x is string => typeof x === "string" && !LOCKED_ROOMS.has(x),
          )
        : [],
      roomOrder:
        Array.isArray(parsed.roomOrder) && parsed.roomOrder.length > 0
          ? [
              ...parsed.roomOrder.filter((x): x is string => typeof x === "string"),
              ...DEFAULT_ROOM_ORDER.filter((r) => !parsed.roomOrder?.includes(r)),
            ]
          : [...DEFAULT_ROOM_ORDER],
    };
  } catch {
    return base;
  }
}

export function saveNavPrefs(prefs: NavPrefs, storage?: Pick<Storage, "setItem"> | null): void {
  if (!storage) return;
  try {
    storage.setItem(NAV_PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

export function reorderList<T>(list: readonly T[], fromIdx: number, toIdx: number): T[] {
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) {
    return [...list];
  }
  const copy = [...list];
  const [item] = copy.splice(fromIdx, 1);
  copy.splice(toIdx, 0, item);
  return copy;
}

export function toggleInList(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}
