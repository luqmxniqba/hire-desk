import { authenticatorCode, finishSetUp } from "../e2e/support";
import { ask, codeIn, expect, idOf, invent, letter, letters, problem, query, register, settings, settleIn, signIn, test } from "./support";

test("somebody joins with a code from their email, and leaves without a trace", async ({ cast }) => {
  const page = await cast.visitor();
  const person = invent("Marguerite");
  // Nothing of the demonstration exists here.
  for (const path of ["/demo", "/demo/mailbox"]) expect((await page.request.get(path)).status(), path).toBe(404);

  await ask(page, person);
  await page.getByLabel("Six-digit code").fill("000000");
  await expect(problem(page)).toContainText("That code is wrong or has expired");
  const { subject, text } = await letter(person.email);
  expect(subject).toContain(codeIn({ to: "", subject, text, html: "" }));
  await page.getByLabel("Six-digit code").fill(codeIn(await letter(person.email)));
  await page.waitForURL(/\/welcome\/about$/);

  // What keeps them signed in is out of reach of scripts, and lasts no longer than promised.
  const cookies = (await page.context().cookies()).filter(({ name }) => /^escarla[-_](auth|session)/.test(name));
  expect(cookies.length).toBeGreaterThanOrEqual(2);
  for (const { name, httpOnly, sameSite, expires } of cookies) {
    expect({ name, httpOnly, sameSite }).toEqual({ name, httpOnly: true, sameSite: "Lax" });
    expect(expires, name).toBeLessThan(Date.now() / 1000 + 30 * 86_400 + 60);
  }

  await settleIn(page, person, "Woman", "Men");
  const id = (await idOf(person))!;
  const files = () => query<{ name: string }>("select name from storage.objects where bucket_id = 'member-media' and owner_id is null and name = any($1)", [keys]);
  const keys = (await query<{ name: string }>("select o.name from app.photos p join storage.objects o on o.name like p.storage_key || '%' where p.user_id = $1", [id])).map(({ name }) => name);
  expect(keys.length).toBeGreaterThanOrEqual(3);

  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Enter your password to confirm").fill("not the password");
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel("Enter your password to confirm").fill(person.secret);
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("heading", { name: /^Your account will be deleted on / })).toBeVisible();

  // The day comes. Only the scheduler can start the work.
  await query("update app.accounts set deletion_due_at = now() - interval '1 minute' where id = $1", [id]);
  const run = (secret: string) => page.request.get("/api/cron/retention", { headers: { authorization: `Bearer ${secret}` } });
  expect((await run("guess")).status()).toBe(404);
  const done = await run(settings().cronSecret);
  expect(await done.json()).toMatchObject({ results: [{ job: "retention", ok: true }] });
  expect(await idOf(person)).toBeUndefined();
  expect(await query("select 1 from app.accounts where id = $1", [id])).toEqual([]);
  expect(await files()).toEqual([]);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in/);
  await signIn(page, person);
  await expect(problem(page)).toBeVisible();
});

test("an address belongs to whoever reads its email, and nobody else learns who has one", async ({ cast }) => {
  const owner = invent("Beatrice");
  const stranger = { ...owner, secret: "a sentence only a stranger would write" };
  const [theirs, hers, later] = [await cast.visitor(), await cast.visitor(), await cast.visitor()];

  // A stranger registers the address first, with a password of their own, and waits.
  await ask(theirs, stranger);
  await ask(hers, owner);
  const latest = codeIn(await letter(owner.email, 2));
  await hers.getByLabel("Six-digit code").fill(latest);
  await hers.waitForURL(/\/welcome\/about$/);
  await signIn(theirs, stranger);
  await expect(problem(theirs)).toContainText("don’t match");
  await signIn(theirs, owner);
  await theirs.waitForURL(/\/welcome\/about$/);

  // Registering again looks exactly the same. Only the inbox knows the difference.
  await ask(later, { ...owner, secret: "yet another sentence entirely" });
  const reply = await letter(owner.email, 3);
  expect(reply.text).not.toMatch(/\b\d{6}\b/);
  await later.goto("/forgot");
  await later.getByLabel("Email address").fill(`nobody-${owner.email}`);
  await later.getByRole("button", { name: /code/i }).click();
  await expect(later.getByLabel("Six-digit code")).toBeVisible();
  expect(await letters(`nobody-${owner.email}`)).toEqual([]);
});

test("whoever reads Spanish is written to in Spanish", async ({ cast }) => {
  const page = await cast.visitor();
  const { email, secret } = invent("Ximena");
  await page.goto("/es/join");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(secret);
  await page.locator("form").getByRole("button", { name: "Continuar" }).click();
  const { subject, text, html } = await letter(email);
  expect(text).toMatch(/código|quince minutos/);
  expect(html).toContain('<html lang="es');
  await page.locator("[name=code]").fill(codeIn({ to: email, subject, text, html }));
  await page.waitForURL(/\/es\/welcome\/about$/);
});

test("a session carries on when its token runs out, and is over once it is ended", async ({ cast }) => {
  const page = await cast.visitor();
  const person = invent("Constance");
  await register(page, person);

  const token = async () => {
    const parts = (await page.context().cookies()).filter(({ name }) => name.startsWith("escarla-auth")).sort((a, b) => a.name.localeCompare(b.name));
    const session = JSON.parse(Buffer.from(parts.map(({ value }) => value).join("").replace(/^base64-/, ""), "base64url").toString("utf8")) as { access_token: string; expires_at: number };
    return { parts, session };
  };
  const { parts, session } = await token();
  const old = `base64-${Buffer.from(JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 })).toString("base64url")}`;
  await page.context().clearCookies({ name: /^escarla-auth/ });
  const { domain, path, httpOnly, sameSite } = parts[0]!;
  const size = 3180;
  await page.context().addCookies(
    Array.from({ length: Math.ceil(old.length / size) }, (_, index) => ({
      name: old.length > size ? `escarla-auth.${index}` : "escarla-auth", value: old.slice(index * size, (index + 1) * size), domain, path, httpOnly, sameSite,
    })),
  );
  await page.goto("/welcome");
  await expect(page).toHaveURL(/\/welcome\/about$/);
  expect((await token()).session.access_token).not.toBe(session.access_token);

  await query("delete from auth.sessions where user_id = $1", [await idOf(person)]);
  await page.goto("/welcome");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("two-step sign-in, a forgotten password, a new address and a new password", async ({ cast }) => {
  test.setTimeout(180_000);
  const page = await cast.visitor();
  const person = invent("Rosalind");
  await register(page, person);
  await settleIn(page, person, "Woman", "Men");

  await page.goto("/settings/security");
  // The device is theirs, not the server that passes their requests on.
  await expect(page.getByText(/Chrome/).first()).toBeVisible();
  await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Enter your password to begin").fill(person.secret);
  await dialog.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const { secret, recovery } = await finishSetUp(page);
  await expect(page.getByRole("button", { name: "Get new codes" })).toBeVisible();

  // Forgetting the password does not get anybody round the second step.
  const other = await cast.visitor();
  await other.goto("/forgot");
  await other.getByLabel("Email address").fill(person.email);
  const before = (await letters(person.email)).length;
  await other.getByRole("button", { name: /code/i }).click();
  await other.getByLabel("Six-digit code").fill(codeIn(await letter(person.email, before + 1)));
  person.secret = "something else that nobody would guess";
  await other.getByLabel("New password").fill(person.secret);
  await other.getByRole("button", { name: /password/i }).last().click();
  await expect(other.getByRole("heading", { name: "Your password is changed" })).toBeVisible();
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in/);
  await signIn(page, person);
  await page.waitForURL(/\/sign-in\/two-step/);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in\/two-step/);
  await page.getByLabel("Six-digit code").fill("000000");
  await expect(problem(page)).toBeVisible();
  await page.getByLabel("Six-digit code").fill(authenticatorCode(secret, 1));
  await page.waitForURL(/\/home/);

  // Without the app, a recovery code gets them in and turns it off.
  await signIn(other, person);
  await other.waitForURL(/\/sign-in\/two-step/);
  await other.getByRole("button", { name: "I can’t use my app" }).click();
  await other.getByLabel("Recovery code").fill(recovery[0]!);
  await other.getByRole("button", { name: "Continue" }).click();
  await other.waitForURL(/\/home/);
  expect(await query("select 1 from auth.mfa_factors where user_id = $1", [await idOf(person)])).toEqual([]);

  // One device signs another out.
  await page.goto("/settings/security");
  const devices = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Sign out" }) });
  await expect(devices.first()).toBeVisible();
  const open = await devices.count();
  await devices.first().getByRole("button", { name: "Sign out" }).click();
  await expect(devices).toHaveCount(open - 1);
  await other.goto("/messages");
  await expect(other).toHaveURL(/\/sign-in/);

  // A new address counts once the code sent to it comes back, and the old one is told.
  const old = person.email;
  person.email = invent("Rosalind").email;
  const told = (await letters(old)).length;
  await page.goto("/settings/account");
  await page.getByLabel("New email address").fill(person.email);
  await page.getByLabel("Your password", { exact: true }).fill(person.secret);
  await page.getByRole("button", { name: "Send a code" }).click();
  await page.getByLabel("Six-digit code").fill(codeIn(await letter(person.email)));
  await page.getByRole("button", { name: "Change address" }).click();
  await expect(page.getByText(`You sign in with ${person.email}.`)).toBeVisible();
  await letter(old, told + 1);
  await signIn(other, { ...person, email: old });
  await expect(problem(other)).toBeVisible();
  await signIn(other, person);
  await other.waitForURL(/\/home/);

  // A new password signs everybody else out.
  await page.goto("/settings/security");
  await page.getByLabel("Current password").fill("not the password");
  await page.getByLabel("New password").fill("the last sentence of this story");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(problem(page)).toBeVisible();
  await page.getByLabel("Current password").fill(person.secret);
  await page.getByLabel("New password").fill("the last sentence of this story");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Password changed." }).first()).toBeVisible();
  await other.goto("/messages");
  await expect(other).toHaveURL(/\/sign-in/);
  await page.goto("/messages");
  await expect(page).toHaveURL(/\/messages$/);
});
