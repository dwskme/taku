const DEFAULT_VAULT = "StudioVault";

export function obsidianUrl(relativeFile?: string, vault = DEFAULT_VAULT): string {
  const base = `obsidian://open?vault=${encodeURIComponent(vault)}`;
  if (!relativeFile?.trim()) return base;
  const normalized = relativeFile.trim().replace(/^\/+/, "");
  return `${base}&file=${encodeURIComponent(normalized)}`;
}
