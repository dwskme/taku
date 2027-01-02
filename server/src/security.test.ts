import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getToolPermissionTier } from "./mcp-permissions.ts";
import { checkFileConflict } from "./obsidian.ts";
import { decryptSecret, encryptSecret } from "./secrets.ts";
import { checkTokenBudget, recordTokenUsage, setTokenLimits } from "./token-ledger.ts";
import { validateSlug } from "./vault.ts";

describe("horizon security & governance (#66)", () => {
	test("encrypts/decrypts secrets with AES-256-GCM and rejects tampering", () => {
		const sealed = encryptSecret("sk-test-token-123", "strong-passphrase");
		expect(sealed.alg).toBe("aes-256-gcm");
		expect(decryptSecret(sealed, "strong-passphrase")).toBe("sk-test-token-123");
		expect(() => decryptSecret(sealed, "wrong-passphrase")).toThrow();
		expect(() =>
			decryptSecret({ ...sealed, ciphertext: Buffer.from("tampered").toString("base64") }, "strong-passphrase"),
		).toThrow();
	});

	test("enforces daily token cap and kill-switch", () => {
		const dir = mkdtempSync(join(tmpdir(), "taku-sec-"));
		try {
			setTokenLimits(dir, { daily_token_cap: 100, kill_switch: false });
			expect(checkTokenBudget(dir).allowed).toBe(true);
			recordTokenUsage(dir, { provider: "ollama", tokens_in: 60, tokens_out: 45 });
			const over = checkTokenBudget(dir);
			expect(over.allowed).toBe(false);
			expect(over.remaining_tokens).toBe(0);

			setTokenLimits(dir, { daily_token_cap: 10_000, kill_switch: true });
			expect(checkTokenBudget(dir).allowed).toBe(false);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test("classifies MCP permission tiers and blocks path traversal", () => {
		expect(getToolPermissionTier("vault_search")).toBe("read");
		expect(getToolPermissionTier("vault_doctor")).toBe("read");
		expect(getToolPermissionTier("security_audit")).toBe("read");
		expect(getToolPermissionTier("task_manage")).toBe("local-write");
		expect(getToolPermissionTier("publish_site")).toBe("external-gated");
		expect(getToolPermissionTier("bridge_publish_queue")).toBe("external-gated");
		expect(() => validateSlug("../etc/passwd")).toThrow();
		expect(() => checkFileConflict("/tmp/vault", "../../etc/passwd", 0)).toThrow();
	});
});
