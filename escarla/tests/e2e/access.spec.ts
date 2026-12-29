import { expect, signIn, test, addressOf, password } from "./support";

test.skip(({ isMobile }) => isMobile, "The size of the screen makes no difference here.");

const privatePages = [
  "/home", "/discover", "/connections", "/messages", "/notifications", "/profile", "/settings", "/settings/security", "/support", "/places", "/welcome", "/account/status",
];

test("a private page asks a visitor to sign in, and then takes them there", async ({ cast }) => {
  const page = await cast.visitor();
  for (const path of [...privatePages, "/admin", "/admin/cases"]) {
    await page.goto(path);
    expect(new URL(page.url()).pathname, path).toBe("/sign-in");
    expect(new URL(page.url()).searchParams.get("next")).toBe(path);
  }
  await signIn(page, addressOf("lucia"), password, "/settings/privacy");
  await expect(page).toHaveURL(/\/settings\/privacy$/);

  const spanish = await cast.visitor();
  await spanish.goto("/es/messages");
  expect(new URL(spanish.url()).pathname).toBe("/es/sign-in");
});

test("signing in never sends anybody to another site", async ({ cast }) => {
  for (const next of ["https://example.com/", "//example.com/", "/\\example.com"]) {
    const page = await cast.visitor();
    await signIn(page, addressOf("lucia"), password, next);
    expect(new URL(page.url()).host).toBe("localhost:3210");
  }
});

test("a wrong password and an unknown address get the same answer", async ({ cast }) => {
  const answers: string[] = [];
  for (const email of [addressOf("lucia"), "nobody@demo.escarla.example"]) {
    const page = await cast.visitor();
    await page.goto("/sign-in");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("not the password");
    await page.getByRole("button", { name: "Sign in" }).click();
    answers.push((await page.getByRole("alert").filter({ hasText: /\w/ }).first().textContent()) ?? "");
  }
  expect(answers[0]).toBeTruthy();
  expect(answers[0]).toBe(answers[1]);
});

test.describe("somebody else’s", () => {
  test.use({ tolerated: [/404 \(Not Found\)/] });

  test("conversation, support request and the administration area are simply not there", async ({ cast }) => {
    const clara = await cast.enter("clara", "/messages");
    const conversation = await clara.getByRole("link", { name: /Theo/ }).first().getAttribute("href");
    expect(conversation).toMatch(/^\/messages\/[0-9a-f-]{36}$/);

    const lucia = await cast.enter("lucia");
    // Somebody else’s conversation reads exactly like one that has ended, so an address gives nothing away.
    await lucia.goto(conversation!);
    await expect(lucia.getByRole("heading", { name: "This conversation has ended." })).toBeVisible();
    await expect(lucia.getByText(/Theo|Clara|staircase/)).toHaveCount(0);
    for (const path of ["/support/1566ce46-99e3-58bf-8424-2f73eadc6a89", "/admin", "/admin/members", "/admin/audit", "/members/abcdefghjkmn"]) {
      await lucia.goto(path);
      await expect(lucia.getByRole("heading", { level: 1 }), path).toHaveText(/isn’t here|isn’t available|can’t find|not here/i);
    }
  });
});

test("the server answers nobody who has not signed in, and no other site", async ({ request, cast }) => {
  for (const path of ["/api/media/photo/00000000-0000-4000-8000-000000000000", "/api/conversations/00000000-0000-4000-8000-000000000000/messages", "/api/realtime"]) {
    expect([401, 404], path).toContain((await request.get(path)).status());
  }
  const clara = await cast.enter("clara");
  const refused = await clara.request.post("/api/account/export", { data: { password }, headers: { origin: "https://example.com", "sec-fetch-site": "cross-site" } });
  expect(refused.status()).toBe(403);
  expect((await request.get("/api/cron/all")).status()).toBeGreaterThanOrEqual(401);
});

test("private pages are never offered to a search engine, and public ones say where they live", async ({ request, cast }) => {
  for (const path of ["/home", "/members/abcdefghjkmn", "/admin", "/demo"]) {
    expect((await request.get(path, { maxRedirects: 0 })).headers()["x-robots-tag"], path).toContain("noindex");
  }
  // A demonstration keeps out of search results altogether.
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /");
  const page = await cast.visitor();
  await page.goto("/membership");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "http://localhost:3210/membership");
  await expect(page.locator('link[rel="alternate"][hreflang="es-ES"]')).toHaveAttribute("href", "http://localhost:3210/es/membership");
});

test("the browser is told to run nothing the site did not put there", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  const policy = headers["content-security-policy"]!;
  expect(policy).toMatch(/script-src 'self' 'nonce-[\w-]+' 'strict-dynamic';/);
  expect(policy).toMatch(/style-src 'self' 'nonce-[\w-]+';/);
  expect(policy).toContain("frame-ancestors 'none'");
  expect(headers["strict-transport-security"]).toBeTruthy();
  expect(headers["x-powered-by"]).toBeUndefined();
  const again = (await request.get("/")).headers()["content-security-policy"]!;
  expect(again).not.toBe(policy);
});
