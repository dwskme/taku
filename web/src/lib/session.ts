export const TAB_PROJECT_KEY = "taku-tab-project";

export function readTabProject(search: string, storage?: Pick<Storage, "getItem"> | null): string {
  const params = new URLSearchParams(search);
  const fromUrl = params.get("project")?.trim() ?? "";
  if (fromUrl) return fromUrl;
  return storage?.getItem(TAB_PROJECT_KEY)?.trim() ?? "";
}

export function writeTabProject(
  slug: string,
  storage?: Pick<Storage, "setItem" | "removeItem"> | null,
): void {
  if (!storage) return;
  if (slug) storage.setItem(TAB_PROJECT_KEY, slug);
  else storage.removeItem(TAB_PROJECT_KEY);
}

export function buildProjectUrl(pathname: string, search: string, slug: string): string {
  const params = new URLSearchParams(search);
  if (slug) params.set("project", slug);
  else params.delete("project");
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
