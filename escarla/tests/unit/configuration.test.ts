import { afterEach, describe, expect, it, vi } from "vitest";

const live = {
  ESCARLA_MODE: "live",
  SITE_URL: "https://escarla.test/",
  DATABASE_URL: "postgresql://localhost/escarla",
  SUPABASE_URL: "https://project.supabase.test",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
  SUPABASE_SECRET_KEY: "sb_secret_example",
  APP_SECRET: "0123456789abcdef0123456789abcdef",
  APP_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 7).toString("base64")}`,
  CRON_SECRET: "0123456789abcdef",
  RESEND_API_KEY: "re_example",
  EMAIL_FROM: "Escarla <hello@escarla.test>",
};
const names = [...Object.keys(live), "VERIFICATION_PROVIDER", "BILLING_PROVIDER", "ALLOW_SIMULATED_PROVIDERS", "ANTHROPIC_API_KEY", "ASSIST_MODEL", "EMAIL_API_URL"];

function start(settings: Partial<Record<string, string>>) {
  vi.resetModules();
  for (const name of names) vi.stubEnv(name, settings[name] ?? "");
}
const read = async () => (await import("@/server/env")).env();
afterEach(() => vi.unstubAllEnvs());

describe("a live service", () => {
  it("starts with everything it needs, and without a simulated provider", async () => {
    start(live);
    expect(await read()).toMatchObject({ mode: "live", siteUrl: "https://escarla.test", verificationProvider: "none", billingProvider: "none", assist: null });
  });

  it("refuses to start half configured, and names what is missing", async () => {
    start({ ...live, APP_ENCRYPTION_KEYS: "", CRON_SECRET: "" });
    await expect(read()).rejects.toThrow(/missing: APP_ENCRYPTION_KEYS, CRON_SECRET/);
    // One live credential is enough to mean it.
    start({ SUPABASE_URL: live.SUPABASE_URL });
    await expect(read()).rejects.toThrow(/configured for live use but is missing/);
  });

  it("can write to its members, unless it runs on somebody's own machine", async () => {
    start({ ...live, RESEND_API_KEY: "", EMAIL_FROM: "" });
    await expect(read()).rejects.toThrow(/missing: RESEND_API_KEY, EMAIL_FROM/);
    start({ ...live, RESEND_API_KEY: "", EMAIL_FROM: "", SITE_URL: "http://localhost:3000" });
    expect(await read()).toMatchObject({ mode: "live", email: null });
  });

  it("never sends the key that opens everything to a browser, and never travels in the clear", async () => {
    // The two keys pasted the wrong way round.
    start({ ...live, SUPABASE_PUBLISHABLE_KEY: live.SUPABASE_SECRET_KEY, SUPABASE_SECRET_KEY: live.SUPABASE_PUBLISHABLE_KEY });
    await expect(read()).rejects.toThrow(/must begin with sb_publishable_/);
    start({ ...live, SUPABASE_PUBLISHABLE_KEY: "eyJhbGciOiJIUzI1NiJ9.an.old-key" });
    await expect(read()).rejects.toThrow(/older anon and service_role keys/);
    start({ ...live, SITE_URL: "http://escarla.test" });
    await expect(read()).rejects.toThrow(/must begin with https/);
  });

  it("refuses weak secrets and keys", async () => {
    start({ ...live, APP_SECRET: "short" });
    await expect(read()).rejects.toThrow(/at least 32 characters/);
    start({ ...live, APP_ENCRYPTION_KEYS: "v1:c2hvcnQ=" });
    await expect(read()).rejects.toThrow(/32 bytes/);
  });

  it("refuses simulated checks and payments unless it is a private staging site", async () => {
    start({ ...live, VERIFICATION_PROVIDER: "simulated" });
    await expect(read()).rejects.toThrow(/not allowed in live mode/);
    start({ ...live, VERIFICATION_PROVIDER: "simulated", ALLOW_SIMULATED_PROVIDERS: "true" });
    expect(await read()).toMatchObject({ verificationProvider: "simulated" });
  });

  it("will not guess which model to use", async () => {
    start({ ...live, ANTHROPIC_API_KEY: "key" });
    await expect(read()).rejects.toThrow(/ASSIST_MODEL/);
  });
});

describe("search engines", () => {
  const rules = async () => {
    const answer = (await import("@/app/robots")).default();
    return { answer, blocked: [[answer.rules].flat()[0]!.disallow ?? []].flat(2) };
  };

  it("are kept out of a demonstration altogether", async () => {
    start({ ESCARLA_MODE: "demo", APP_SECRET: live.APP_SECRET });
    expect((await rules()).blocked).toEqual(["/"]);
    expect(await (await import("@/app/sitemap")).default()).toEqual([]);
  });

  it("are offered every public page, and none that is blocked", async () => {
    start(live);
    const { answer, blocked } = await rules();
    expect(answer.sitemap).toBe("https://escarla.test/sitemap.xml");
    const pages = (await (await import("@/app/sitemap")).default()).map(({ url }) => new URL(url).pathname);
    expect(pages.length).toBeGreaterThan(40);
    expect(pages).toEqual(expect.arrayContaining(["/", "/es", "/membership", "/es/membership", "/legal/privacy", "/es/help/refunds"]));
    expect(pages.filter((page) => blocked.some((rule) => page.startsWith(rule)))).toEqual([]);
  });

  it("are kept away from everything a member sees, in every language", async () => {
    start(live);
    const { blocked } = await rules();
    const inside = ["/home", "/discover", "/members/mdtdptf4v3dr", "/messages/1", "/connections", "/notifications", "/profile", "/settings/privacy", "/support/1", "/places", "/welcome/about", "/account/status"];
    for (const path of [...inside, ...inside.map((item) => `/es${item}`), "/admin/members", "/api/realtime", "/demo"]) {
      expect(blocked.some((rule) => path.startsWith(rule)), path).toBe(true);
    }
  });
});
