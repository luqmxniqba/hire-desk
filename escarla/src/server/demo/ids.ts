import { createHash } from "node:crypto";

/** Stable identifiers, so a link to a demonstration page survives a rebuild. */
export function demoId(key: string): string {
  const hash = createHash("sha1").update(`escarla-demo:${key}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

const letters = "23456789abcdefghjkmnpqrstuvwxyz";
export function demoPublicId(key: string): string {
  const bytes = createHash("sha256").update(`escarla-demo-public:${key}`).digest();
  return Array.from(bytes.subarray(0, 12), (byte) => letters[byte % letters.length]).join("");
}

/** A small seeded generator: the same sample figures every time. */
export function sequence(seed: string): () => number {
  let state = createHash("sha256").update(seed).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
