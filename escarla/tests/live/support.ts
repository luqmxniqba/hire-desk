import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { Client, type QueryResultRow } from "pg";
import { expect, picture, test } from "../e2e/support";

export { expect, test };

/** What tests/live/serve.ts started, and where. */
export const settings = () =>
  JSON.parse(readFileSync(".data/live/settings.json", "utf8")) as {
    post: string; supabaseUrl: string; publishableKey: string; databaseUrl: string; cronSecret: string;
  };

/** Asks the database directly, as its owner. For looking at what a page cannot show, and for moving a date. */
export async function query<Row extends QueryResultRow>(text: string, values: unknown[] = []): Promise<Row[]> {
  const client = new Client({ connectionString: settings().databaseUrl });
  await client.connect();
  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

export type Person = { name: string; email: string; secret: string };
export const invent = (name: string): Person => ({ name, email: `${randomUUID()}@example.test`, secret: `a sentence only ${name} would write` });
export const idOf = async ({ email }: Pick<Person, "email">) => (await query<{ id: string }>("select id from auth.users where email = $1", [email]))[0]?.id;

type Letter = { to: string; subject: string; text: string; html: string };
export const letters = async (to: string) => (await (await fetch(`${settings().post}?to=${encodeURIComponent(to)}`)).json()) as Letter[];

/** The nth email an address has been sent, once it is there. */
export async function letter(to: string, nth = 1): Promise<Letter> {
  await expect.poll(async () => (await letters(to)).length, { message: `email ${nth} to ${to}` }).toBeGreaterThanOrEqual(nth);
  return (await letters(to))[nth - 1]!;
}
export const codeIn = ({ text }: Letter) => /\b(\d{6})\b/.exec(text)![1]!;

export const problem = (page: Page) => page.getByRole("alert").filter({ hasText: /\w/ }).first();
export const next = (page: Page) => page.getByRole("button", { name: "Continue" }).click();

/** As far as the page that asks for the emailed code. */
export async function ask(page: Page, { email, secret }: Person) {
  await page.goto("/join");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(secret);
  await next(page);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

/** Registers somebody and confirms their address, which signs them in. */
export async function register(page: Page, person: Person) {
  await ask(page, person);
  await page.getByLabel("Six-digit code").fill(codeIn(await letter(person.email)));
  await page.waitForURL(/\/welcome\/about$/);
}

export async function signIn(page: Page, { email, secret }: Pick<Person, "email" | "secret">) {
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Finishes a profile with one photograph, and passes the simulated identity check. */
export async function settleIn(page: Page, { name }: Person, self: "Woman" | "Man", seeks: "Men" | "Women") {
  const step = (path: string) => page.waitForURL(new RegExp(`/welcome/${path}$`));
  await page.getByLabel("Name", { exact: false }).first().fill(name);
  await page.locator("[name=birth_day]").fill("14");
  await page.locator("[name=birth_month]").selectOption("5");
  await page.locator("[name=birth_year]").fill(String(new Date().getFullYear() - 38));
  await next(page);
  await step("identity");
  await page.getByText(self, { exact: true }).click();
  await page.getByText(seeks, { exact: true }).click();
  await page.getByText(/I agree to Escarla using these answers/).click();
  await next(page);
  await step("intentions");
  await page.locator('label:has(input[name="intentions[]"])').first().click();
  await next(page);
  await step("place");
  await page.locator("select[name=area_id]").selectOption("london");
  await next(page);
  await step("interests");
  for (const index of [0, 3, 6]) await page.locator('label:has(input[name="interests[]"])').nth(index).click();
  await next(page);
  await step("words");
  await page.getByLabel(/introduc/i).fill("I restore old clocks and cook on Sundays. Ask me why the hall clock is always seven minutes fast.");
  await next(page);
  await step("photographs");
  await page.locator("input[type=file]").setInputFiles(await picture(page));
  await expect(page.locator('img[src*="/api/media/photo/"]').first()).toBeVisible({ timeout: 20_000 });
  await next(page);
  await step("privacy");
  await next(page);
  await step("standards");
  for (const box of ["terms", "community", "privacy"]) {
    await page.locator("label").filter({ has: page.locator(`input[name=${box}]`) }).locator("[aria-hidden]").click();
  }
  await page.getByRole("button", { name: "Agree and finish" }).click();
  await page.waitForURL(/\/welcome\/verify$/);
  await page.getByRole("button", { name: "Start the check" }).click();
  await page.waitForURL(/\/demo\/verification\//);
  await page.getByRole("button", { name: /Everything matches/ }).click();
  await page.waitForURL(/\/home/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
}
