import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, picture, test } from "./support";

const next = (page: Page) => page.getByRole("button", { name: "Continue" }).click();
const step = (page: Page, name: string) => page.waitForURL(new RegExp(`/welcome/${name}$`));

test("somebody new can join, step by step, and leave off and come back", async ({ cast, isMobile }) => {
  test.setTimeout(120_000);
  const page = await cast.visitor();
  const email = `${randomUUID()}@example.test`;
  const secret = "a sentence nobody would guess";

  await page.goto("/");
  await page.getByRole("link", { name: "Create your profile" }).first().click();
  await expect(page).toHaveURL(/\/join$/);

  await page.getByLabel("Email address").fill("not an address");
  await page.getByLabel("Password", { exact: true }).fill("short");
  await next(page);
  await expect(page.getByLabel("Email address")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(secret);
  await next(page);
  // The demonstration shows the email instead of sending it.
  await page.getByRole("button", { name: "Use this code" }).click();

  // Nobody under eighteen gets past the first question.
  await step(page, "about");
  await page.getByLabel("Name", { exact: false }).first().fill("Marguerite");
  const year = new Date().getFullYear();
  await page.locator("[name=birth_day]").fill("31");
  await page.locator("[name=birth_month]").selectOption("12");
  await page.locator("[name=birth_year]").fill(String(year - 17));
  await next(page);
  await expect(page.getByRole("alert").filter({ hasText: /18/ })).toBeVisible();
  await page.locator("[name=birth_day]").fill("14");
  await page.locator("[name=birth_month]").selectOption("5");
  await page.locator("[name=birth_year]").fill(String(year - 38));
  await next(page);

  // Answers about gender and attraction need their own permission.
  await step(page, "identity");
  await page.getByText("Woman", { exact: true }).click();
  await page.getByText("Men", { exact: true }).click();
  await next(page);
  await expect(page.locator("input[name=consent]")).toHaveAttribute("aria-invalid", "true");
  await page.getByText(/I agree to Escarla using these answers/).click();
  await next(page);

  await step(page, "intentions");
  await page.locator('label:has(input[name="intentions[]"])').first().click();
  await next(page);

  // Everything so far is there when they come back.
  await step(page, "place");
  await page.getByRole("button", { name: "Finish later" }).or(page.getByRole("link", { name: "Finish later" })).click();
  await expect(page).not.toHaveURL(/welcome/);
  await page.goto("/sign-in");
  if (page.url().includes("/sign-in")) {
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(secret);
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  await step(page, "place");
  await page.locator("select[name=area_id]").selectOption("london");
  await next(page);

  await step(page, "interests");
  for (const index of [0, 3, 6]) await page.locator('label:has(input[name="interests[]"])').nth(index).click();
  await next(page);

  // Ways to be reached elsewhere stay out of a profile.
  await step(page, "words");
  await page.getByLabel(/introduc/i).fill("I restore old clocks and cook on Sundays. Write to me on whatsapp 07700 900123 and I’ll tell you more.");
  await next(page);
  await expect(page.getByRole("alert").filter({ hasText: /\w/ }).first()).toBeVisible();
  await page.getByLabel(/introduc/i).fill("I restore old clocks and cook on Sundays. Ask me why the hall clock is always seven minutes fast.");
  await next(page);

  await step(page, "photographs");
  await page.locator("input[type=file]").setInputFiles(await picture(page));
  await expect(page.locator('img[src*="/api/media/photo/"]').first()).toBeVisible({ timeout: 20_000 });
  await next(page);

  await step(page, "privacy");
  await next(page);
  await step(page, "standards");
  await page.getByRole("button", { name: "Agree and finish" }).click();
  // Whoever misses something is taken to it.
  await expect(page.locator("input[name=terms]")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("input[name=terms]")).toBeFocused();
  for (const name of ["terms", "community", "privacy"]) {
    await page.locator("label").filter({ has: page.locator(`input[name=${name}]`) }).locator("[aria-hidden]").click();
    await expect(page.locator(`input[name=${name}]`)).toBeChecked();
  }
  await page.getByRole("button", { name: "Agree and finish" }).click();

  // The simulated identity check says what it is, and keeps only the outcome.
  await page.waitForURL(/\/welcome\/verify$/);
  await page.getByRole("button", { name: "Start the check" }).click();
  await page.waitForURL(/\/demo\/verification\//);
  await page.getByRole("button", { name: /pass|match|succe/i }).first().click();
  await page.waitForURL(/\/home/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Marguerite");
  await page.goto("/discover");
  await expect(page.locator('main a[href^="/members/"]').first()).toBeVisible();
  if (isMobile) await expect(page.getByRole("navigation", { name: "Escarla" }).last()).toBeVisible();
});
