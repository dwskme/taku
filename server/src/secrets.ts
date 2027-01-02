import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

export interface EncryptedSecret {
	alg: "aes-256-gcm";
	salt: string;
	iv: string;
	tag: string;
	ciphertext: string;
}

export function encryptSecret(plaintext: string, passphrase: string): EncryptedSecret {
	if (!passphrase) throw new Error("Passphrase is required");
	const salt = randomBytes(16);
	const iv = randomBytes(12);
	const key = scryptSync(passphrase, salt, 32);
	const cipher = createCipheriv("aes-256-gcm", key, iv);
	const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
	const tag = cipher.getAuthTag();

	return {
		alg: "aes-256-gcm",
		salt: salt.toString("base64"),
		iv: iv.toString("base64"),
		tag: tag.toString("base64"),
		ciphertext: encrypted.toString("base64"),
	};
}

export function decryptSecret(payload: EncryptedSecret, passphrase: string): string {
	if (!passphrase) throw new Error("Passphrase is required");
	if (payload.alg !== "aes-256-gcm") throw new Error(`Unsupported algorithm: ${payload.alg}`);
	const salt = Buffer.from(payload.salt, "base64");
	const iv = Buffer.from(payload.iv, "base64");
	const tag = Buffer.from(payload.tag, "base64");
	const ciphertext = Buffer.from(payload.ciphertext, "base64");
	const key = scryptSync(passphrase, salt, 32);
	const decipher = createDecipheriv("aes-256-gcm", key, iv);
	decipher.setAuthTag(tag);
	const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
	return decrypted.toString("utf8");
}
