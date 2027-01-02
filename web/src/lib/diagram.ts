export function buildThemedD2Source(source: string, theme: "ink" | "paper"): string {
  const cleaned = source.replace(/^#\s*theme:\s*(?:ink|paper)\s*\r?\n/i, "").trimStart();
  return `# theme: ${theme}\n${cleaned}`;
}

export function buildMermaidStarter(project: string): string {
  const name = (project || "Taku").trim().replace(/"/g, "'");
  return `flowchart LR
  A["${name} Vault"] --> B["Local CLI / MCP"]
  B --> C["Preview & Critique"]
  C --> D["Approved Publish"]`;
}
