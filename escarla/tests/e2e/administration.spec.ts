import type { Page } from "@playwright/test";
import { addressOf, answered, expect, test } from "./support";

/** Opens a dialog from its button, fills it in, and waits for it to close. */
async function decide(page: Page, within: ReturnType<Page["locator"]>, button: string, fill: (dialog: ReturnType<Page["getByRole"]>) => Promise<void>, confirm: string) {
  await within.getByRole("button", { name: button, exact: true }).click();
  const dialog = page.getByRole("dialog");
  // Nothing consequential happens without a reason or a choice.
  await dialog.getByRole("button", { name: confirm, exact: true }).click();
  await expect(dialog.getByRole("alert").first()).toBeVisible();
  await fill(dialog);
  await dialog.getByRole("button", { name: confirm, exact: true }).click();
  await expect(dialog).toBeHidden();
}
const row = (page: Page, text: string | RegExp) => page.getByRole("listitem").filter({ hasText: text });
const line = (page: Page, text: string | RegExp) => page.getByRole("row").filter({ hasText: text });

test("a photograph and an unclear identity check are decided by a person", async ({ cast }, info) => {
  const phone = info.project.name === "phone";
  const [key, name] = phone ? ["oliver", "Oliver"] : ["marcus", "Marcus"];
  const staff = await cast.enter("staff-moderator", "/admin/photographs");
  const photo = row(staff, name!);
  await expect(photo.getByRole("img")).toHaveAttribute("alt", "Covered photograph");
  await answered(staff, () => staff.getByRole("button", { name: "Begin the review" }).click());
  await expect(photo.getByRole("img")).not.toHaveAttribute("alt", "Covered photograph");
  if (phone) await photo.getByRole("button", { name: "Approve" }).click();
  else await decide(staff, photo, "Decline", async (dialog) => void (await dialog.getByLabel("Why").selectOption({ label: "Taken from somewhere else" })), "Decline it");
  await expect(photo).toHaveCount(0);

  await staff.goto("/admin/identity");
  const check = row(staff, name!);
  await decide(staff, check, phone ? "Confirm" : "Decline", (dialog) => dialog.getByLabel("Reason").fill("The specialist’s own notes settle it."), phone ? "Confirm it" : "Decline it");
  await expect(check).toHaveCount(0);
  await expect(line(staff, name!)).toContainText(phone ? "Verified" : "Not verified");

  const member = await cast.enter(key!, "/notifications");
  await expect(member.getByText(phone ? "Your identity is confirmed" : "We couldn’t confirm your identity this time")).toBeVisible();
  if (phone) {
    await member.goto("/profile/edit/photographs");
    await expect(member.getByText(/^1 of /)).toBeVisible();
    await expect(member.getByText(/Waiting for review|Not approved/)).toHaveCount(0);
  } else {
    await member.getByText("One of your photographs couldn’t be approved").click();
    await expect(member.getByText("It seems to have been taken from somewhere else.")).toBeVisible();
  }
});

test("a question is answered, and the answer reaches whoever asked", async ({ cast }, info) => {
  const [key, name, subject] = info.project.name === "phone" ? ["imogen", "Imogen", "Changing to yearly later on"] : ["priya", "Priya", "Reporting something from a conversation I ended"];
  const words = "Yes, and nothing you’ve paid for is lost. It’s under Settings, Membership.";
  const staff = await cast.enter("staff-support", "/admin/support");
  await staff.getByRole("link", { name: new RegExp(subject!) }).click();
  await expect(staff.getByRole("heading", { level: 1, name: subject })).toBeVisible();
  await staff.getByRole("button", { name: "Send the reply" }).click();
  await expect(staff.getByRole("alert").filter({ hasText: /\w/ }).first()).toBeVisible();
  await staff.getByLabel("Your reply").fill(words);
  await staff.getByRole("button", { name: "Send the reply" }).click();
  await expect(staff.getByRole("listitem").filter({ hasText: words })).toBeVisible();

  const member = await cast.enter(key!, "/support");
  await member.getByRole("link", { name: new RegExp(subject!) }).click();
  await expect(member.getByText(words)).toBeVisible();
  await member.getByLabel("Your reply").fill("That answers it, thank you.");
  await member.getByRole("button", { name: "Send reply" }).click();
  await expect(member.getByText("That answers it, thank you.")).toBeVisible();

  // Writing again puts the request back among those that need a reply.
  await staff.goto("/admin/support");
  await expect(staff.getByRole("link", { name: new RegExp(`${subject}.*${name}`) })).toBeVisible();
  await staff.goto("/admin/refunds");
  await expect(staff.getByRole("button", { name: "Refund", exact: true })).toHaveCount(0);
});

test("a refund is paid or declined, and the member can read why", async ({ cast }, info) => {
  const phone = info.project.name === "phone";
  const [key, reason] = phone ? ["sebastian", "I meant to choose the monthly membership"] : ["adaeze", "My bank shows this payment twice."];
  const staff = await cast.enter("staff-finance", "/admin/refunds");
  const request = row(staff, reason!);
  // Finance sees payments, and not who made them.
  await expect(request).not.toContainText(/Sebastian|Adaeze/);
  const note = phone ? "The yearly membership has been in use since May, so we can’t refund it. You can stop it renewing." : "Your bank took it twice. We’ve sent the second one back.";
  await decide(staff, request, phone ? "Decline" : "Refund", (dialog) => dialog.getByLabel(phone ? "Why, for the member" : "Note to the member").fill(note), phone ? "Decline it" : "Refund it");
  await expect(request).toHaveCount(0);
  const member = await cast.enter(key!, "/settings/membership");
  await expect(member.getByText(note, { exact: false })).toBeVisible();
});

test.describe("only once", () => {
  test.skip(({ isMobile, viewport }) => isMobile || (viewport?.width ?? 0) < 1000, "changes something there is one of");

  test("a held message is read for a reason, and never arrives", async ({ cast }) => {
    const staff = await cast.enter("staff-moderator", "/admin/messages");
    const held = row(staff, "Victor");
    await decide(staff, held, "Read the message", (dialog) => dialog.getByLabel("Why do you need to see it?").fill("Stopped by the check for payment requests"), "Read it");
    await expect(held.getByText("Could you send me £200 until Friday?", { exact: false })).toBeVisible();
    await decide(staff, held, "Don’t deliver", (dialog) => dialog.getByLabel("Reason").fill("Asks a stranger for money."), "Keep it back");
    await expect(held).toHaveCount(0);
    const other = await cast.enter("helena", "/messages");
    await expect(other.getByText("£200", { exact: false })).toHaveCount(0);
  });

  test("an alert is dismissed or becomes a case, and a case has a history", async ({ cast }) => {
    const staff = await cast.enter("staff-safety", "/admin/alerts");
    const quiet = row(staff, /Pressure to move elsewhere[\s\S]*Mateo/);
    await decide(staff, quiet, "Dismiss", (dialog) => dialog.getByLabel("Reason").fill("They swapped numbers after a month of talking."), "Dismiss it");
    await expect(quiet).toHaveCount(0);
    await decide(staff, row(staff, /Unusually fast activity[\s\S]*Marcus/), "Open a case", (dialog) => dialog.getByLabel("What needs looking at").fill("Twenty likes in four minutes, from a new account."), "Open it");
    await staff.goto("/admin/cases");
    await staff.getByRole("link", { name: /Scam or fraud Marcus/ }).click();
    await decide(staff, staff.locator("main"), "Escalate", (dialog) => dialog.getByLabel("What has changed").fill("The photograph belongs to another member."), "Escalate");
    await expect(staff.getByText("Emergency", { exact: true }).first()).toBeVisible();
    await staff.getByRole("button", { name: "Give to a colleague" }).click();
    const pass = staff.getByRole("dialog");
    await pass.getByLabel("Colleague").selectOption({ label: "Tom Okafor" });
    await pass.getByRole("button", { name: "Give it to them" }).click();
    await expect(staff.getByText("With Tom Okafor.")).toBeVisible();
    await answered(staff, () => staff.getByRole("button", { name: "Summarise the case" }).click());
    await expect(staff.getByText("Put together by rules from what’s on record.", { exact: false })).toBeVisible();
    await decide(staff, staff.locator("main"), "Close", (dialog) => dialog.getByLabel("What was found and decided").fill("Asked them for a new photograph."), "Close the case");
    await expect(staff.getByRole("button", { name: "Reopen" })).toBeVisible();
    for (const event of ["Case opened", "Escalated", "Taken", "Closed"]) await expect(staff.getByText(event, { exact: true }).first()).toBeVisible();
  });

  test("a price and an offer change on the site as soon as they are saved", async ({ cast }) => {
    const owner = await cast.enter("staff-owner", "/admin/prices");
    const site = await cast.visitor();
    const shown = async () => {
      await site.goto("/membership");
      await site.getByText("Yearly", { exact: false }).first().click();
      await site.getByText("EUR", { exact: true }).click();
      return site.locator("section").filter({ has: site.getByRole("heading", { name: "Elite", exact: true }) }).last().textContent();
    };
    expect(await shown()).toContain("€882");
    for (const [amount, seen] of [["900.00", "€900"], ["882.00", "€882"]] as const) {
      await line(owner, "Elite, yearly").getByRole("button", { name: "Change" }).last().click();
      const dialog = owner.getByRole("dialog", { name: "Elite, yearly, in euros" });
      await dialog.getByLabel("Price").fill("a lot");
      await dialog.getByLabel("Reason").fill("Trying the form out");
      await dialog.getByRole("button", { name: "Save the price" }).click();
      await expect(dialog.getByRole("alert")).toBeVisible();
      await dialog.getByLabel("Price").fill(amount);
      await dialog.getByRole("button", { name: "Save the price" }).click();
      await expect(dialog).toBeHidden();
      expect(await shown()).toContain(seen);
    }

    await owner.getByRole("button", { name: "New offer" }).click();
    const offer = owner.getByRole("dialog", { name: "New offer" });
    await offer.getByLabel("Code").fill("spring27");
    await offer.getByLabel("Percent off").fill("10");
    await offer.getByLabel("Payments it covers").fill("1");
    await offer.getByRole("button", { name: "Create it" }).click();
    await expect(offer).toBeHidden();
    await expect(line(owner, "SPRING27")).toContainText("10% off the first payment of any membership");
    await line(owner, "SPRING27").getByRole("button", { name: "Edit" }).click();
    const edit = owner.getByRole("dialog", { name: "Edit SPRING27" });
    await edit.getByRole("checkbox", { name: "Can be used now" }).uncheck({ force: true });
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(line(owner, "SPRING27")).toContainText("Switched off");
  });

  test.describe("access", () => {
    test.use({ tolerated: [/404 \(Not Found\).*\/admin\/figures/] });
    test("a colleague gets the access they were given, and loses it at once", async ({ cast }) => {
    const owner = await cast.enter("staff-owner", "/admin/staff");
    const noor = await cast.enter("noor", "/home");
    const refused = async (path: string) => {
      const response = await noor.goto(path);
      expect(response?.status()).toBe(404);
      await expect(noor.getByRole("heading", { name: "This page isn’t here" })).toBeVisible();
    };
    const add = async (email: string) => {
      const dialog = owner.getByRole("dialog", { name: "Add somebody" });
      await dialog.getByLabel("Their email address").fill(email);
      await dialog.getByLabel("Name colleagues will see").fill("Noor Haddad");
      await dialog.getByLabel("Role").selectOption({ index: 6 });
      await dialog.getByLabel("Reason").fill("Helping with the monthly report");
      await dialog.getByRole("button", { name: "Add them" }).click();
      return dialog;
    };
    await owner.getByRole("button", { name: "Add somebody" }).click();
    await expect((await add("nobody@example.test")).getByRole("alert")).toBeVisible();
    await expect(await add(addressOf("noor"))).toBeHidden();
    await expect(line(owner, "Noor Haddad")).toContainText("Analyst");
    await noor.goto("/admin/figures");
    await expect(noor.getByRole("heading", { level: 1, name: "Figures" })).toBeVisible();
    await expect(noor.getByRole("navigation", { name: "Administration" }).getByRole("link")).toHaveText(["Today", "Figures"]);

    await line(owner, "Noor Haddad").getByRole("button", { name: "Edit" }).click();
    const edit = owner.getByRole("dialog", { name: "Noor Haddad" });
    await edit.getByRole("checkbox", { name: "Has access" }).uncheck({ force: true });
    await edit.getByLabel("Reason").fill("The report is finished");
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(line(owner, "Noor Haddad")).toContainText("No access");
    await refused("/admin/figures");
    // Nobody can change their own access.
    await expect(line(owner, "Morgan Ellis").getByRole("button")).toHaveCount(0);
    });
  });

  test("how long records are kept is a setting, and the privacy policy follows it", async ({ cast }) => {
    const owner = await cast.enter("staff-owner", "/admin/retention");
    const policy = await cast.visitor();
    const promised = async () => {
      await policy.goto("/legal/privacy");
      return policy.getByRole("row").filter({ hasText: "Which days your account was used" }).textContent();
    };
    const before = await promised();
    const days = line(owner, "Days each member was active");
    for (const count of ["90", "400"]) {
      await days.getByRole("button", { name: "Edit" }).click();
      const dialog = owner.getByRole("dialog", { name: "Days each member was active" });
      await dialog.getByLabel("Days to keep it").fill(count);
      await dialog.getByLabel("Reason").fill("Checking that the policy keeps up");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toBeHidden();
      if (count === "90") expect(await promised()).not.toBe(before);
      else expect(await promised()).toBe(before);
    }
    await answered(owner, () => owner.getByRole("button", { name: "See what the next run would delete" }).click());
    await expect(owner.getByText("Counted only. Nothing has been deleted.")).toBeVisible();

    await owner.goto("/admin/system");
    const email = line(owner, "Tries again to send anything");
    await answered(owner, () => email.getByRole("button", { name: "Run now" }).click());
    await expect(email).not.toContainText("Never");
  });

  test("private details are shown for a reason, and the log keeps it", async ({ cast }) => {
    const staff = await cast.enter("staff-safety", "/admin/members");
    await staff.getByLabel("Name or email address").fill("nobody@example.test");
    await staff.getByRole("button", { name: "Find" }).click();
    await expect(staff.getByText("No account uses that address.")).toBeVisible();
    await staff.getByLabel("Name or email address").fill(addressOf("james"));
    await staff.getByRole("button", { name: "Find" }).click();
    await staff.waitForURL(/\/admin\/members\/[0-9a-f-]{36}$/);
    await expect(staff.getByText(addressOf("james"))).toHaveCount(0);
    const why = `Matching a bank’s letter, ${Date.now()}`;
    await decide(staff, staff.locator("main"), "Show email and date of birth", (dialog) => dialog.getByLabel("Why do you need to see it?").fill(why), "Show them");
    await expect(staff.getByText(addressOf("james"))).toBeVisible();

    await staff.goto("/admin/audit?view=private");
    await expect(line(staff, why)).toContainText("Nadia Rahman");
    await staff.getByRole("button", { name: "Check the log is intact" }).click();
    await expect(staff.getByText("The log is intact")).toBeVisible();
  });
});
