import { expect, test } from "./support";

const people = { phone: "elias", desktop: "priya" } as const;

test("a membership is chosen, paid for, cancelled, kept and refunded", async ({ cast }, info) => {
  test.setTimeout(120_000);
  const page = await cast.enter(people[info.project.name as keyof typeof people], "/settings/membership");
  await expect(page.getByText("You’re on Standard, which is free and stays that way.")).toBeVisible();

  // The price, the renewal, the reminders and the way out are all beside the button.
  await page.goto("/settings/membership/premium");
  const pay = page.getByRole("button", { name: /^Subscribe and pay £39\.99/ });
  await expect(pay).toBeVisible();
  for (const term of ["Leaves your account today", "Then", "Cancelling", "Changing your mind", "Reminders"]) {
    await expect(page.locator("form dt").getByText(term, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(/simulat/i).first()).toBeVisible();

  // Nobody is assumed to have given up the days they are allowed.
  await pay.click();
  await expect(page.getByRole("alert").filter({ hasText: /\w/ }).first()).toBeVisible();

  await page.getByLabel("Promotional code").fill("NOTACODE");
  await page.getByRole("button", { name: "Use code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /code/i })).toBeVisible();
  await page.getByLabel("Promotional code").fill("welcome25");
  await page.getByRole("button", { name: "Use code" }).click();
  await expect(page.getByText("25% off your first 3 payments")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Subscribe and pay £29\.99/ })).toBeVisible();
  await page.getByText("Straight away", { exact: true }).click();
  await page.getByRole("button", { name: /^Subscribe and pay £29\.99/ }).click();
  await page.waitForURL(/\/settings\/membership$/);
  await expect(page.getByRole("heading", { name: "Premium" }).first()).toBeVisible();
  await expect(page.getByText(/^Renews on .+ for £29\.99, until you cancel\.$/)).toBeVisible();
  await expect(page.getByText("Paid", { exact: true })).toBeVisible();

  // What was paid for works at once.
  await page.goto("/connections?list=likes");
  await expect(page.getByRole("link", { name: "See Premium" })).toHaveCount(0);

  // Two steps to leave, one to change their mind.
  await page.goto("/settings/membership");
  await page.getByRole("link", { name: "Cancel membership" }).click();
  await page.waitForURL(/\/cancel$/);
  await page.getByRole("button", { name: "Cancel membership" }).click();
  await expect(page.getByText(/^You’ve cancelled\. Premium is yours until/)).toBeVisible();
  await page.getByRole("button", { name: "Keep my membership" }).click();
  await expect(page.getByText(/^Renews on /)).toBeVisible();

  // Moving up starts now, and the days not used come back.
  await page.goto("/settings/membership/elite?interval=year");
  await page.getByText("Straight away", { exact: true }).click();
  await expect(page.locator("form dt").getByText("Returned to you", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Subscribe and pay £768/ }).click();
  await page.waitForURL(/\/settings\/membership$/);
  await expect(page.getByRole("heading", { name: "Elite" }).first()).toBeVisible();

  // And within fourteen days it can all be undone.
  await page.goto("/settings/membership/cancel");
  await page.getByRole("button", { name: /^Cancel and refund £/ }).click();
  await page.waitForURL(/\/settings\/membership$/);
  await expect(page.getByText("You’re on Standard, which is free and stays that way.")).toBeVisible();
  await expect(page.getByText(/refunded/i).first()).toBeVisible();
});

test("somebody can wait for their fourteen days and pay nothing until then", async ({ cast }, info) => {
  const page = await cast.enter(info.project.name === "phone" ? "lucia" : "arjun", "/settings/membership/premium?interval=year");
  await page.locator("label", { hasText: "Once your 14 days to change your mind are over" }).click();
  await page.getByRole("button", { name: /^Subscribe and pay £384 on / }).click();
  await page.waitForURL(/\/settings\/membership$/);
  await expect(page.getByText(/^Starts on .+, when we’ll take £384\. Cancel before then and you pay nothing\.$/)).toBeVisible();
  await expect(page.getByText("No payments yet.")).toBeVisible();
  await page.getByRole("link", { name: "Cancel membership" }).click();
  await expect(page.getByText("Nothing has been charged, and nothing will be.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel membership" }).click();
  await expect(page.getByText("You’re on Standard, which is free and stays that way.")).toBeVisible();
});
