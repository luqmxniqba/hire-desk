import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentStep, decodeBase32, encodeBase32, matchTotp, totpAt } from "@/server/auth/totp";

const key = (letter: string) => Buffer.alloc(32, letter).toString("base64");
/** The module as it is after a start with these keys. */
const withKeys = async (keys: string) => {
  vi.resetModules();
  vi.stubEnv("ESCARLA_MODE", "demo");
  vi.stubEnv("APP_SECRET", "a secret for these tests and nothing else");
  vi.stubEnv("APP_ENCRYPTION_KEYS", keys);
  return import("@/server/crypto");
};
beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("what is sealed before it is stored", () => {
  it("opens for the same purpose and subject, and for nothing else", async () => {
    const { seal, unseal, unsealOrNull } = await withKeys(`v1:${key("a")}`);
    const sealed = seal("Thursday at seven", "message", "one");
    expect(sealed).not.toContain("Thursday");
    expect(sealed).not.toBe(seal("Thursday at seven", "message", "one"));
    expect(unseal(sealed, "message", "one")).toBe("Thursday at seven");
    expect(() => unseal(sealed, "message", "two")).toThrow();
    expect(() => unseal(sealed, "evidence", "one")).toThrow();
    expect(unsealOrNull(sealed, "note", "one")).toBeNull();
  });

  it("cannot be altered", async () => {
    const { seal, unseal } = await withKeys(`v1:${key("a")}`);
    const [id, iv, body] = seal("Thursday at seven", "message", "one").split(".") as [string, string, string];
    const bytes = Buffer.from(body, "base64url");
    bytes[0]! ^= 1;
    expect(() => unseal([id, iv, bytes.toString("base64url")].join("."), "message", "one")).toThrow();
  });

  it("still opens after a new key is put in front of the old one", async () => {
    const before = (await withKeys(`v1:${key("a")}`)).seal("kept", "note", "one");
    const { seal, unseal } = await withKeys(`v2:${key("b")},v1:${key("a")}`);
    expect(unseal(before, "note", "one")).toBe("kept");
    expect(seal("new", "note", "one")).toMatch(/^v2\./);
    await expect(async () => (await withKeys(`v2:${key("b")}`)).unseal(before, "note", "one")).rejects.toThrow(/No encryption key "v1"/);
  });
});

describe("a signed value", () => {
  it("is refused when anything about it has changed", async () => {
    const { sign, verifySigned } = await withKeys(`v1:${key("a")}`);
    const signed = sign("pending.123", "code");
    expect(verifySigned(signed, "code")).toBe("pending.123");
    expect(verifySigned(signed, "session")).toBeNull();
    for (const value of [undefined, "", ".", "pending.124" + signed.slice(11), `${signed}0`]) expect(verifySigned(value, "code")).toBeNull();
  });
});

describe("codes from an authenticator app", () => {
  // The secret and answers published with RFC 6238, cut to six digits.
  const secret = encodeBase32(Buffer.from("12345678901234567890"));

  it.each([[59, "287082"], [1_111_111_109, "081804"], [1_111_111_111, "050471"], [1_234_567_890, "005924"], [2_000_000_000, "279037"], [20_000_000_000, "353130"]])(
    "match the standard at %i seconds",
    (seconds, code) => {
      expect(totpAt(secret, currentStep(seconds * 1000))).toBe(code);
    },
  );

  it("work once, half a minute either side, and then stop", () => {
    const now = 1_234_567_890_000;
    const step = currentStep(now);
    const code = totpAt(secret, step);
    expect(matchTotp(secret, code, null, now)).toBe(step);
    expect(matchTotp(secret, code, step, now)).toBeNull();
    expect(matchTotp(secret, code, null, now + 30_000)).toBe(step);
    expect(matchTotp(secret, code, null, now + 90_000)).toBeNull();
    for (const wrong of ["", "12345", "1234567", "abcdef"]) expect(matchTotp(secret, wrong, null, now)).toBeNull();
  });

  it("survive being written down and typed back", () => {
    const bytes = Buffer.from([0, 1, 2, 250, 255, 128, 7]);
    const written = encodeBase32(bytes);
    expect(decodeBase32(written.toLowerCase().replace(/(.{4})/g, "$1 "))).toEqual(bytes);
  });
});
