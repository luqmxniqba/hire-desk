import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

const derive = (password: string, salt: Buffer, length: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, length, options, (error, key) => (error ? reject(error) : resolve(key))),
  );

const cost = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 32, cost);
  return `scrypt$${cost.N}$${cost.r}$${cost.p}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt = "", key = ""] = stored.split("$");
  if (scheme !== "scrypt") return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: cost.maxmem,
  });
  return timingSafeEqual(expected, actual);
}

/** Spends the same time as a real check, so an unknown address answers no faster than a known one. */
let decoy: Promise<string> | undefined;
export async function wasteTime(password: string): Promise<false> {
  decoy ??= hashPassword("not a real password");
  await verifyPassword(password, await decoy);
  return false;
}

/**
 * Length beats complexity rules (NCSC and NIST guidance), so the only other test is against the
 * passwords everyone tries first.
 */
const common = new Set(
  `123456789012 1234567890123 password1234 password12345 passwordpassword qwertyuiop12 qwertyuiop123
  qwerty123456 iloveyou1234 iloveyouforever letmein12345 welcome12345 administrator adminadmin123
  abcdefghijkl abc123456789 000000000000 111111111111 123123123123 football1234 liverpool123 princess1234
  sunshine1234 superman1234 michael12345 charlie12345 escarla12345 escarlaescarla`
    .split(/\s+/)
    .filter(Boolean),
);
export function isCommonPassword(password: string, email: string): boolean {
  const lower = password.toLowerCase();
  const name = email.toLowerCase().split("@")[0] ?? "";
  return common.has(lower) || /^(.)\1+$/.test(lower) || (name.length > 3 && lower.replace(/\d+$/, "") === name);
}
