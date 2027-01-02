import { describe, expect, test } from "bun:test";
import { buildMermaidStarter, buildThemedD2Source } from "./diagram";

describe("diagram helpers", () => {
  test("prepends theme comment idempotently", () => {
    const once = buildThemedD2Source("a -> b", "paper");
    expect(once).toBe("# theme: paper\na -> b");
    const twice = buildThemedD2Source(once, "ink");
    expect(twice).toBe("# theme: ink\na -> b");
  });

  test("builds valid mermaid flowchart starter", () => {
    const mmd = buildMermaidStarter("Demo");
    expect(mmd).toContain("flowchart LR");
    expect(mmd).toContain("Demo Vault");
  });
});
