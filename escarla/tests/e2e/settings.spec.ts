import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { addressOf, answered, expect, password, signIn, test } from "./support";

/** What an authenticator app would show, `ahead` half-minutes from now. */
function code(secret: string, ahead = 0): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((letter) => letters.indexOf(letter).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + ahead));
  const digest = createHmac("sha1", key).update(counter).digest();
  const at = digest[19]! & 15;
  return String((digest.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const saved = (page: Page, text: string | RegExp) => expect(page.getByRole("status").filter({ hasText: text }).first()).toBeVisible();

/** The rest of setting up two-step sign-in, from the dialog that is showing the key to scan. */
async function finishSetUp(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Scan this with an authenticator app" })).toBeVisible();
  const secret = (await dialog.locator("p.font-mono").textContent())!.replace(/\s/g, "");
  await dialog.getByLabel("Code from the app").fill(code(secret));
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(dialog.getByRole("heading", { name: "Your recovery codes" })).toBeVisible();
  const recovery = await dialog.getByRole("listitem").allTextContents();
  await dialog.getByRole("button", { name: "I’ve saved them" }).click();
  return { secret, recovery };
}
/** As far as the second step, with the password only. */
async function halfway(page: Page, key: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill(addressOf(key));
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/sign-in\/two-step/);
}

test("two-step sign-in, its recovery codes, and a new password", async ({ cast }, info) => {
  test.setTimeout(120_000);
  const key = info.project.name === "phone" ? "kenji" : "zara";
  const page = await cast.enter(key, "/settings/security");
  const elsewhere = await cast.enter(key, "/home");

  await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Enter your password to begin").fill("not the password");
  await dialog.getByRole("button", { name: "Set up two-step sign-in" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel("Enter your password to begin").fill(password);
  await dialog.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const { secret, recovery } = await finishSetUp(page);
  expect(new Set(recovery).size).toBeGreaterThanOrEqual(8);
  await expect(page.getByRole("button", { name: "Get new codes" })).toBeVisible();

  // The password alone is not enough any more, and a code works once.
  const third = await cast.visitor();
  await halfway(third, key);
  await third.goto("/messages");
  await expect(third).toHaveURL(/\/sign-in/);
  if (!third.url().includes("two-step")) await third.goto("/sign-in/two-step");
  await third.getByLabel("Six-digit code").fill("000000");
  await expect(third.getByRole("alert").filter({ hasText: /\w/ }).first()).toBeVisible();
  await third.getByLabel("Six-digit code").fill(code(secret, 1));
  await third.waitForURL((url) => !url.pathname.startsWith("/sign-in"));

  // Without the app, a recovery code gets them in and switches two-step sign-in off.
  const fourth = await cast.visitor();
  await halfway(fourth, key);
  await fourth.getByRole("button", { name: "I can’t use my app" }).click();
  await fourth.getByLabel("Recovery code").fill(recovery[0]!);
  await fourth.getByRole("button", { name: "Continue" }).click();
  await fourth.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
  await fourth.goto("/settings/security");
  await expect(fourth.getByRole("button", { name: "Set up two-step sign-in" })).toBeVisible();
  await expect(fourth.getByText("Signed in with a recovery code")).toBeVisible();

  // Signing one device out, then a new password, which signs out all the others.
  const devices = fourth.getByRole("listitem").filter({ has: fourth.getByRole("button", { name: "Sign out" }) });
  const before = await devices.count();
  expect(before).toBeGreaterThanOrEqual(3);
  await devices.first().getByRole("button", { name: "Sign out" }).click();
  await expect(devices).toHaveCount(before - 1);
  const next = "a different sentence entirely";
  await fourth.getByLabel("Current password").fill(password);
  await fourth.getByLabel("New password").fill(next);
  await fourth.getByRole("button", { name: "Change password" }).click();
  await saved(fourth, "Password changed.");
  await elsewhere.goto("/messages");
  await expect(elsewhere).toHaveURL(/\/sign-in/);
  await page.goto("/messages");
  await expect(page).toHaveURL(/\/sign-in/);
  await signIn(elsewhere, addressOf(key), next);

  // Put back, so that the demonstration password works for whoever comes next.
  await fourth.reload();
  await fourth.getByLabel("Current password").fill(next);
  await fourth.getByLabel("New password").fill(password);
  await fourth.getByRole("button", { name: "Change password" }).click();
  await saved(fourth, "Password changed.");
});

test("somebody can take their data, pause, leave, and change their mind", async ({ cast }, info) => {
  test.setTimeout(90_000);
  const [key, name] = info.project.name === "phone" ? ["robin", "Robin"] : ["luca", "Luca"];
  const page = await cast.enter(key!, "/settings/data");
  await page.getByLabel("Enter your password to continue").fill(password);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^escarla-\d{4}-\d\d-\d\d\.json$/);
  const text = await readFile(await download.path(), "utf8");
  const data = JSON.parse(text) as Record<string, unknown>;
  expect(text).toContain(name);
  expect(text).toContain(addressOf(key!));
  expect(Object.keys(data).length).toBeGreaterThan(8);
  // Their own data, in words: nothing sealed, and nothing about how the service protects people.
  expect(text).not.toMatch(/cipher|storage_key|body_digest|risk_signal|password_hash/);

  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Pause my account" }).click();
  await page.getByRole("dialog").or(page.getByRole("alertdialog")).getByRole("button", { name: "Pause my account" }).click();
  await expect(page.getByRole("heading", { name: "Your account is paused" })).toBeVisible();
  await page.goto("/discover");
  await expect(page).toHaveURL(/\/account\/status$/);
  await page.getByRole("button", { name: "Come back" }).click();
  await page.waitForURL(/\/home$/);

  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel("Enter your password to confirm").fill(password);
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("heading", { name: /^Your account will be deleted on / })).toBeVisible();
  await page.getByRole("button", { name: "Keep my account" }).click();
  await page.waitForURL(/\/home$/);
});

test("a choice about privacy is kept, and so are a language and an address", async ({ cast }, info) => {
  test.setTimeout(90_000);
  const key = info.project.name === "phone" ? "daniel" : "ari";
  const page = await cast.enter(key, "/settings/privacy");
  const shown = page.getByRole("switch", { name: /^Show me in Discover/ });
  const was = await shown.isChecked();
  await answered(page, () => shown.click({ force: true }));
  await page.reload();
  expect(await shown.isChecked()).toBe(!was);
  await answered(page, () => shown.click({ force: true }));
  // Incognito belongs to Elite, and hiding altogether is free for everyone.
  await expect(page.getByRole("switch", { name: /^Incognito/ })).toBeDisabled();

  await page.goto("/settings/account");
  await page.getByText("Español", { exact: true }).click();
  await page.waitForURL(/\/es\/settings\/account$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await page.getByText("English", { exact: true }).click();
  await page.waitForURL(/3210\/settings\/account$/);

  // A new address is used only after the code sent to it comes back.
  const other = `${key}-${Date.now()}@example.test`;
  for (const address of [other, addressOf(key)]) {
    await page.goto("/settings/account");
    await page.getByLabel("New email address").fill(address);
    await page.getByLabel("Your password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Send a code" }).click();
    await expect(page.getByText(`We’ve sent a code to ${address}.`)).toBeVisible();
    const inbox = await page.context().newPage();
    await inbox.goto("/demo/mailbox");
    const sent = await inbox.locator("details").first().textContent();
    await inbox.close();
    await page.getByLabel("Six-digit code").fill(/\b(\d{6})\b/.exec(sent!)![1]!);
    await page.getByRole("button", { name: "Change address" }).click();
    await expect(page.getByText(`You sign in with ${address}.`)).toBeVisible();
  }
});

test.describe("only once", () => {
  test.skip(({ isMobile, viewport }) => isMobile || (viewport?.width ?? 0) < 1000, "the size of the screen makes no difference");

  test("recovery codes are replaced, two-step sign-in is switched off, and everybody else is signed out", async ({ cast }) => {
    test.setTimeout(90_000);
    const page = await cast.enter("mateo", "/settings/security");
    const elsewhere = await cast.enter("mateo", "/home");
    const dialog = page.getByRole("dialog");
    await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
    await dialog.getByLabel("Enter your password to begin").fill(password);
    await dialog.getByRole("button", { name: "Set up two-step sign-in" }).click();
    const { recovery: old } = await finishSetUp(page);

    // New codes put the old ones out of use.
    await page.getByRole("button", { name: "Get new codes" }).click();
    await dialog.getByLabel("Enter your password to begin").fill("not the password");
    await dialog.getByRole("button", { name: "Get new codes" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await dialog.getByLabel("Enter your password to begin").fill(password);
    await dialog.getByRole("button", { name: "Get new codes" }).click();
    await expect(dialog.getByRole("heading", { name: "Your recovery codes" })).toBeVisible();
    const fresh = await dialog.getByRole("listitem").allTextContents();
    expect(fresh).toHaveLength(old.length);
    expect(fresh.filter((entry) => old.includes(entry))).toEqual([]);
    await dialog.getByRole("button", { name: "I’ve saved them" }).click();
    await expect(page.getByText(`${fresh.length} recovery codes left`)).toBeVisible();
    const other = await cast.visitor();
    await halfway(other, "mateo");
    await other.getByRole("button", { name: "I can’t use my app" }).click();
    await other.getByLabel("Recovery code").fill(old[0]!);
    await other.getByRole("button", { name: "Continue" }).click();
    await expect(other.getByRole("alert").filter({ hasText: /\w/ }).first()).toBeVisible();
    await expect(other).toHaveURL(/two-step/);

    // Switching it off takes the password again. After that the password alone is enough.
    await page.getByRole("button", { name: "Turn off" }).click();
    await dialog.getByRole("button", { name: "Turn off" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await dialog.getByLabel("Your password").fill(password);
    await dialog.getByRole("button", { name: "Turn off" }).click();
    await saved(page, "Two-step sign-in is off.");
    const another = await cast.visitor();
    await signIn(another, addressOf("mateo"), password);

    await page.reload();
    await page.getByRole("button", { name: "Sign out everywhere else" }).click();
    await saved(page, "Every other device has been signed out.");
    for (const device of [elsewhere, other, another]) {
      await device.goto("/messages");
      await expect(device).toHaveURL(/\/sign-in/);
    }
    await page.goto("/messages");
    await expect(page).toHaveURL(/\/messages$/);
  });

  test("prices in another currency, fewer emails, and consent taken back", async ({ cast }) => {
    const page = await cast.enter("victor", "/settings/account");
    await answered(page, () => page.getByText("Euros", { exact: false }).first().click());
    await page.goto("/settings/membership");
    await expect(page.getByText("€45.99", { exact: false }).first()).toBeVisible();
    await page.goto("/settings/account");
    await answered(page, () => page.getByText("Pounds", { exact: false }).first().click());
    await page.goto("/settings/membership");
    await expect(page.getByText("£39.99", { exact: false }).first()).toBeVisible();

    await page.goto("/settings/notifications");
    const likes = page.getByRole("switch", { name: "When somebody likes me" });
    const was = await likes.isChecked();
    await answered(page, () => likes.click({ force: true }));
    await page.reload();
    expect(await likes.isChecked()).toBe(!was);
    await answered(page, () => likes.click({ force: true }));

    // Escarla cannot introduce anybody without this consent, so taking it back closes the account.
    await page.goto("/settings/privacy");
    await page.getByRole("button", { name: "Withdraw and close my account" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Enter your password to confirm").fill(password);
    await dialog.getByRole("button", { name: "Delete my account" }).click();
    await expect(page.getByRole("heading", { name: /^Your account will be deleted on / })).toBeVisible();
    await expect(page.getByText("Keeping your account means agreeing again", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Keep my account" }).click();
    await page.waitForURL(/\/home$/);
    await page.goto("/settings/data");
    await expect(page.getByRole("listitem").filter({ hasText: "Use of sensitive information for introductions" })).toContainText("Agreed");
  });
});
