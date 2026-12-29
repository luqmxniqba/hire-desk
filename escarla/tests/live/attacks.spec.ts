import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Page } from "@playwright/test";
import { authenticatorCode } from "../e2e/support";
import { expect, idOf, invent, query, register, settings, signIn, test } from "./support";

/**
 * Two things reach every browser: the publishable key, and in a member's own page the short-lived
 * token that brings it live updates. These tests hold both, and try everything else with them.
 */
const alone = { auth: { persistSession: false, autoRefreshToken: false } };
const tokenOf = (page: Page) => page.evaluate(async () => ((await (await fetch("/api/realtime/token")).json()) as { token: string }).token);

function withToken(token?: string): SupabaseClient {
  const { supabaseUrl, publishableKey } = settings();
  return createClient(supabaseUrl, publishableKey, token ? { ...alone, accessToken: async () => token } : alone);
}
async function auth(path: string, token: string, method = "GET", body?: object) {
  const { supabaseUrl, publishableKey } = settings();
  const response = await fetch(`${supabaseUrl}/auth/v1${path}`, {
    method,
    headers: { apikey: publishableKey, authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: (await response.json().catch(() => ({}))) as { error_code?: string; email?: string } & Record<string, unknown> };
}

test("nobody can register or sign in by going round this server", async () => {
  const stranger = withToken();
  const { email, secret } = invent("Nobody");
  expect((await stranger.auth.signUp({ email, password: secret })).error?.code).toBe("signup_disabled");
  expect((await stranger.auth.signInWithOtp({ email })).error?.code).toMatch(/signup_disabled|otp_disabled/);
  expect((await stranger.auth.signInAnonymously()).error).toBeTruthy();
  expect(await idOf({ email })).toBeUndefined();
});

test("neither the key nor a member's own token reads or stores anything", async ({ cast }) => {
  const page = await cast.visitor();
  const person = invent("Ines");
  await register(page, person);
  for (const visitor of [withToken(), withToken(await tokenOf(page))]) {
    for (const table of ["accounts", "profiles", "messages", "email_outbox"]) {
      const { data, error } = await visitor.schema("app").from(table).select("*").limit(1);
      expect(data, table).toBeNull();
      expect(error?.code, table).toBe("PGRST106");
      expect((await visitor.from(table).select("*").limit(1)).error, table).toBeTruthy();
    }
    expect((await visitor.schema("app").rpc("sign_in_for", { p_email: person.email })).error).toBeTruthy();
    expect((await visitor.rpc("sign_in_for", { p_email: person.email })).error).toBeTruthy();

    const store = visitor.storage.from("member-media");
    expect((await visitor.storage.listBuckets()).data ?? []).toEqual([]);
    expect((await store.list()).data ?? []).toEqual([]);
    expect((await store.upload("stolen/picture.webp", new Blob(["x"], { type: "image/webp" }))).error).toBeTruthy();
    const [file] = await query<{ name: string }>("select name from storage.objects where bucket_id = 'member-media' limit 1");
    if (file) {
      expect((await store.download(file.name)).data).toBeNull();
      expect((await store.createSignedUrl(file.name, 60)).data?.signedUrl).toBeFalsy();
      expect((await fetch(store.getPublicUrl(file.name).data.publicUrl)).ok).toBe(false);
    }
  }
});

test("a stolen token opens no page here, and cannot take the account over", async ({ cast }) => {
  const page = await cast.visitor();
  const person = invent("Imelda");
  await register(page, person);
  const id = (await idOf(person))!;
  const token = await tokenOf(page);

  // Dressed up as the cookie it came from, with and without a guess at the one it cannot copy.
  const claims = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8")) as { session_id: string; exp: number };
  const session = { access_token: token, refresh_token: "unknown", token_type: "bearer", expires_in: 3600, expires_at: claims.exp, user: { id } };
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  for (const guess of [null, `${claims.session_id}~${id}.${"0".repeat(64)}`]) {
    const thief = await cast.visitor();
    const url = new URL(page.url()).origin;
    await thief.context().addCookies([{ name: "escarla-auth", value, url }, ...(guess ? [{ name: "escarla_session", value: guess, url }] : [])]);
    await thief.goto("/welcome");
    await expect(thief).toHaveURL(/\/sign-in/);
    expect((await thief.request.get("/api/realtime/token")).status()).toBe(401);
    expect((await thief.request.get("/api/account/export")).ok()).toBe(false);
  }

  expect((await auth("/admin/users", token)).status).toBe(403);
  expect((await auth("/user", token, "PUT", { password: "the thief chose this one" })).body.error_code).toBe("current_password_required");
  await auth("/user", token, "PUT", { email: invent("Thief").email });
  expect((await query<{ email: string }>("select email from auth.users where id = $1", [id]))[0]!.email).toBe(person.email);

  // The service would let a token add a second factor, which would lock its owner out.
  const enrolled = await auth("/factors", token, "POST", { factor_type: "totp", friendly_name: "not theirs" });
  const { id: factor, totp } = enrolled.body as unknown as { id: string; totp: { secret: string } };
  const challenge = await auth(`/factors/${factor}/challenge`, token, "POST");
  const verified = await auth(`/factors/${factor}/verify`, token, "POST", { challenge_id: challenge.body.id, code: authenticatorCode(totp.secret) });
  expect(verified.status).toBe(200);
  const stronger = (verified.body as { access_token: string }).access_token;
  expect((await auth("/user", stronger, "PUT", { password: "the thief chose this one" })).body.error_code).toBe("current_password_required");
  await page.context().clearCookies();
  await signIn(page, person);
  await page.waitForURL(/\/welcome\/about$/);
  expect(await query("select 1 from auth.mfa_factors where user_id = $1", [id])).toEqual([]);
});

test("live updates reach only the person they are about, and only the service sends them", async ({ cast }) => {
  const [mine, theirs] = [await cast.visitor(), await cast.visitor()];
  const [one, two] = [invent("Odile"), invent("Tamsin")];
  await register(mine, one);
  await register(theirs, two);
  const [myId, theirId] = [(await idOf(one))!, (await idOf(two))!];
  const token = await tokenOf(mine);

  const heard: string[] = [];
  const join = async (client: SupabaseClient, topic: string, options = { private: true }) => {
    await client.realtime.setAuth();
    const channel = client.channel(topic, { config: options }).on("broadcast", { event: "*" }, ({ event }) => void heard.push(`${topic} ${event}`));
    const state = await new Promise<string>((resolve) => channel.subscribe((status) => status !== "CLOSED" && resolve(status)));
    return { channel, state };
  };
  const [first, second, third, stranger] = [withToken(token), withToken(token), withToken(token), withToken()];
  try {
    const listening = await join(first, `user:${myId}`);
    expect(listening.state).toBe("SUBSCRIBED");
    const refused = await Promise.all([
      join(second, `user:${theirId}`),
      join(third, "conversation:00000000-0000-4000-8000-000000000000"),
      join(stranger, `user:${myId}`),
    ]);
    expect(refused.map(({ state }) => state)).toEqual(Array(3).fill("CHANNEL_ERROR"));

    // A page can listen, but what it sends goes nowhere, even to a channel of its own.
    const speaking = await join(second, `user:${myId}`);
    expect(speaking.state).toBe("SUBSCRIBED");
    await speaking.channel.send({ type: "broadcast", event: "notification", payload: {} });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(heard).toEqual([]);
    // The service's own word does arrive.
    await query("select app.broadcast($1, 'notification', '{}'::jsonb)", [`user:${myId}`]);
    await expect.poll(() => heard).toContain(`user:${myId} notification`);
  } finally {
    await Promise.all([first, second, third, stranger].map((client) => client.realtime.disconnect()));
  }
});
