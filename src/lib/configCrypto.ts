import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const PREFIX = "v1";
export const SECRET_MASK = "***";

function key(): Buffer {
  const raw = process.env.CONFIG_ENCRYPTION_KEY_BASE64;
  if (raw) {
    const buffer = Buffer.from(raw, "base64");
    if (buffer.length === 32) return buffer;
  }
  // Fallback development: turunkan kunci 32 byte dari AUTH_SECRET.
  // Produksi sebaiknya mengisi CONFIG_ENCRYPTION_KEY_BASE64.
  return createHash("sha256").update(process.env.AUTH_SECRET || "dev-secret-change-me").digest();
}

export function encryptConfig(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${PREFIX}:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptConfig(payload: string) {
  const [version, ivB64, tagB64, dataB64] = payload.split(":");
  if (version !== PREFIX || !ivB64 || !tagB64 || !dataB64) {
    throw new Error("Payload konfigurasi terenkripsi tidak valid");
  }
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}

/** Nilai yang disimpan untuk config: rahasia dienkripsi, biasa disimpan apa adanya. */
export function encodeConfigValue(raw: string, isSecret: boolean) {
  return isSecret ? JSON.stringify({ __enc: true, v: encryptConfig(raw) }) : raw;
}

/** Nilai yang aman ditampilkan/di-histori. */
export function maskConfigValue(stored: string, isSecret: boolean) {
  if (isSecret) return SECRET_MASK;
  return stored.length > 80 ? `${stored.slice(0, 80)}…` : stored;
}

export function isEncryptedConfigValue(stored: string): string | null {
  try {
    const parsed = JSON.parse(stored) as { __enc?: boolean; v?: string };
    return parsed.__enc && typeof parsed.v === "string" ? parsed.v : null;
  } catch {
    return null;
  }
}
