import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { env } from "@/server/env";

/**
 * Application-level encryption for anything a database leak must not reveal: message text,
 * private notes, evidence snapshots and two-step secrets.
 *
 * AES-256-GCM with a key derived per purpose and per subject (for example, per conversation), so
 * one record's ciphertext cannot be moved to another. This is encryption at rest, not end-to-end:
 * the server can decrypt, which is what makes scam detection and reporting possible. The privacy
 * pages say so in plain words.
 */

type Purpose = "message" | "note" | "evidence" | "totp" | "photo-url";

function deriveKey(master: Buffer, purpose: Purpose, subject: string): Buffer {
  return Buffer.from(hkdfSync("sha256", master, subject, `escarla/${purpose}`, 32));
}

export function seal(plaintext: string, purpose: Purpose, subject: string): string {
  const { current, keys } = env().encryption;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(keys.get(current)!, purpose, subject), iv);
  cipher.setAAD(Buffer.from(`${purpose}:${subject}`));
  const sealed = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return `${current}.${iv.toString("base64url")}.${sealed.toString("base64url")}`;
}

export function unseal(sealed: string, purpose: Purpose, subject: string): string {
  const [keyId = "", iv = "", body = ""] = sealed.split(".");
  const master = env().encryption.keys.get(keyId);
  if (!master) throw new Error(`No encryption key "${keyId}" is configured`);
  const bytes = Buffer.from(body, "base64url");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    deriveKey(master, purpose, subject),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAAD(Buffer.from(`${purpose}:${subject}`));
  decipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(0, -16)), decipher.final()]).toString("utf8");
}

/** For showing a list where one unreadable row must not take the page down. */
export function unsealOrNull(sealed: string | null, purpose: Purpose, subject: string): string | null {
  if (!sealed) return null;
  try {
    return unseal(sealed, purpose, subject);
  } catch (error) {
    console.error(`[crypto] could not open a ${purpose}`, error instanceof Error ? error.message : error);
    return null;
  }
}

/** One-way, keyed. Used where only equality matters: codes, addresses, provider references. */
export function keyedHash(value: string, purpose: string): string {
  return createHmac("sha256", env().secret).update(`${purpose}\0${value}`).digest("hex");
}

export function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqual(one: string, other: string): boolean {
  const a = Buffer.from(one);
  const b = Buffer.from(other);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

/** Six digits without modulo bias. */
export function randomDigits(length = 6): string {
  let digits = "";
  while (digits.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < 250 && digits.length < length) digits += String(byte % 10);
    }
  }
  return digits;
}

/** A tamper-proof value for a cookie or a link: payload.signature */
export function sign(payload: string, purpose: string): string {
  return `${payload}.${keyedHash(payload, `sign:${purpose}`)}`;
}

export function verifySigned(value: string | undefined, purpose: string): string | null {
  if (!value) return null;
  const split = value.lastIndexOf(".");
  if (split < 1) return null;
  const payload = value.slice(0, split);
  return safeEqual(value.slice(split + 1), keyedHash(payload, `sign:${purpose}`)) ? payload : null;
}
