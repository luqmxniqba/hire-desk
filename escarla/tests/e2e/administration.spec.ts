import type { Page } from "@playwright/test";
import { addressOf, answered, expect, password, signIn, test } from "./support";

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

    // One that was approved can still be taken down, from the member's page. That is a decision they can question.
    await line(staff, name!).getByRole("link", { name: name! }).click();
    await staff.waitForURL(/\/admin\/members\//);
    await decide(staff, staff.locator("main"), "Look at the photographs", (dialog) => dialog.getByLabel("Why do you need to see it?").fill("Somebody else says it’s theirs"), "Open them");
    await decide(staff, staff.locator("main"), "Take down", async (dialog) => void (await dialog.getByLabel("What they will read").selectOption({ label: "Taken from somewhere else" })), "Take it down");
    await expect(staff.getByText("Not shown", { exact: false })).toBeVisible();
    await expect(staff.getByRole("button", { name: "Take down" })).toHaveCount(0);
    await member.goto("/account/status");
    await expect(member.getByRole("heading", { name: "A photograph was removed" })).toBeVisible();
    await expect(member.getByText("It seems to have been taken from somewhere else.")).toBeVisible();
    await expect(member.getByText("Ask for a second look")).toBeVisible();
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

  test("an intimate picture comes down for somebody without an account, and the police can be told", async ({ cast }) => {
    const page = await cast.visitor();
    await page.goto("/contact?topic=intimate");
    await page.getByLabel("Your name").fill("Jo");
    await page.getByLabel("Email address").fill("jo-intimate@example.test");
    await page.getByLabel("Where is it, and what does it show?").fill("Mateo, in London. The second photograph is of me.");
    await page.getByRole("button", { name: "Send message" }).click();
    // Both answers are needed before the law's clock can start.
    await expect(page.getByRole("alert").filter({ hasText: /\w/ }).first()).toBeVisible();
    await page.getByText("Yes", { exact: true }).click();
    await page.getByText(/It’s an intimate picture, the person in it never agreed/).click();
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText(/within 48 hours at the most/)).toBeVisible();

    const staff = await cast.enter("staff-safety", "/admin/cases");
    const main = staff.locator("main");
    await staff.getByRole("link", { name: /Intimate image abuse Nobody named .*Take down: \d+ h left/ }).click();
    // It can't be set aside without a word to whoever asked.
    await staff.getByRole("button", { name: "Close", exact: true }).click();
    const closing = staff.getByRole("dialog", { name: "Close this case" });
    await closing.getByLabel("What was found and decided").fill("I don’t think it is an intimate picture.");
    await closing.getByRole("button", { name: "Close the case" }).click();
    await expect(closing.getByText("Write to whoever asked for the picture to go first", { exact: false })).toBeVisible();
    await staff.keyboard.press("Escape");

    await decide(staff, main, "Say who it’s about", async (dialog) => {
      await dialog.getByLabel(/^Email address/).fill(addressOf("mateo"));
      await dialog.getByLabel("How you know").fill("The name and the city match.");
    }, "Name them");
    await decide(staff, main, "Look at the photographs", (dialog) => dialog.getByLabel("Why do you need to see it?").fill("Finding the one they mean"), "Open them");
    await staff.getByRole("button", { name: "Take down" }).last().click();
    const removal = staff.getByRole("dialog", { name: "Take this photograph down" });
    await removal.getByLabel("What they will read").selectOption({ index: 1 });
    await removal.getByLabel("Your reasons").fill("It is them, and they never agreed to it.");
    await removal.getByRole("button", { name: "Take it down" }).click();
    await expect(removal).toBeHidden();
    await expect(staff.getByText("No longer shown", { exact: true })).toBeVisible();
    await expect(staff.getByText(/Take down: /)).toHaveCount(0);

    await decide(staff, main, "Say who was told", async (dialog) => {
      await dialog.getByLabel("Who was told").selectOption({ label: "The police" });
      await dialog.getByLabel("The reference they gave").fill("CAD 1842");
    }, "Save it");
    await expect(staff.getByText(/Nothing about Mateo is deleted before/)).toBeVisible();
    await decide(staff, main, "Close", (dialog) => dialog.getByLabel("What was found and decided").fill("Down, and reported."), "Close the case");
    for (const event of ["Member named", "Taken down", "Copies", "Reported to the authorities", "Closed"]) await expect(staff.getByText(event, { exact: true }).first()).toBeVisible();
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
    await expect(staff.getByText("The log is intact", { exact: true })).toBeVisible();
  });

  test("a warning, a limit and a closed account each do what they say, and can be lifted", async ({ cast }) => {
    test.setTimeout(120_000);
    const staff = await cast.enter("staff-safety", "/admin/members");
    await staff.getByLabel("Name or email address").fill(addressOf("beatrix"));
    await staff.getByRole("button", { name: "Find" }).click();
    await staff.waitForURL(/\/admin\/members\/[0-9a-f-]{36}$/);
    const member = await cast.enter("beatrix", "/home");
    const act = async (kind: string, message: string) => {
      await staff.getByRole("button", { name: "Act on the account" }).click();
      const dialog = staff.getByRole("dialog", { name: "A decision about Beatrix" });
      await dialog.getByLabel("What should happen").selectOption({ label: kind });
      await dialog.getByLabel("What for").selectOption({ label: "Harassment or threats" });
      await dialog.getByLabel("What Beatrix will read").fill(message);
      await dialog.getByLabel("Your reasons").fill("Repeated after being asked to stop.");
      await dialog.getByRole("button", { name: kind }).click();
      await expect(dialog).toBeHidden();
    };
    const lift = async () => {
      await staff.reload();
      await decide(staff, staff.locator("main"), "Lift the decision", (dialog) => dialog.getByLabel("Reason").fill("They have understood, and apologised."), "Lift it");
    };

    // A warning changes nothing except what is on their record.
    await act("Give a warning", "Please take no for an answer the first time.");
    await member.goto("/notifications");
    await member.getByText("A message from the safety team").first().click();
    await expect(member.getByRole("heading", { name: "A warning" })).toBeVisible();
    await expect(member.getByText("Please take no for an answer the first time.")).toBeVisible();
    await member.goto("/discover");
    await expect(member.getByText("Your account is limited for now")).toHaveCount(0);

    // A limit lets them read, and nothing else. An appeal can also leave a decision standing.
    await act("Limit the account", "You wrote again after a second warning.");
    await member.goto("/discover");
    await expect(member.getByRole("heading", { name: "Introductions are paused" })).toBeVisible();
    await expect(member.getByRole("article")).toHaveCount(0);
    await member.getByRole("link", { name: "See the details" }).click();
    await expect(member.getByRole("heading", { level: 1, name: "Your account is limited for now" })).toBeVisible();
    await expect(member.getByText("The reason is below", { exact: false })).toBeVisible();
    await member.getByText("Ask for a second look").first().click();
    await member.getByLabel("What should we know?").first().fill("I didn’t think they minded.");
    await member.getByRole("button", { name: "Send appeal" }).first().click();
    await expect(member.getByText("Your appeal is with a reviewer.", { exact: false })).toBeVisible();
    const owner = await cast.enter("staff-owner", "/admin/appeals");
    await owner.getByRole("listitem").filter({ hasText: "Beatrix says" }).getByRole("button", { name: "Decide" }).click();
    const appeal = owner.getByRole("dialog", { name: "Decide this appeal" });
    await appeal.getByLabel("The first decision").selectOption({ label: "Stands" });
    await appeal.getByLabel("Why").fill("They had told you twice, in writing.");
    await appeal.getByRole("button", { name: "Send the decision" }).click();
    await expect(appeal).toBeHidden();
    await expect(line(owner, "They had told you twice, in writing.")).toContainText("Decision stands");
    await member.reload();
    await expect(member.getByText(/Your appeal was reviewed on .* and the decision stands\. They had told you twice/)).toBeVisible();
    await lift();
    await member.goto("/discover");
    await expect(member.getByRole("heading", { name: "Introductions are paused" })).toHaveCount(0);

    // Closing an account signs them out everywhere. Signing in again leads to the reasons, and nowhere else.
    await act("Close the account", "You opened a second conversation to carry on.");
    await member.goto("/messages");
    await expect(member).toHaveURL(/\/sign-in/);
    await signIn(member, addressOf("beatrix"), password, "/messages");
    await expect(member).toHaveURL(/\/account\/status$/);
    await expect(member.getByRole("heading", { name: "Your account has been closed" })).toBeVisible();
    await expect(member.getByText("You opened a second conversation to carry on.")).toBeVisible();
    await lift();
    await member.goto("/messages");
    await expect(member).toHaveURL(/\/messages$/);
    await staff.reload();
    for (const kind of ["Warning", "Account limited", "Account closed", "Account reinstated"]) await expect(staff.getByText(kind, { exact: true }).first()).toBeVisible();
  });

  test("an account held after an emergency report opens again when the case is closed", async ({ cast }) => {
    const member = await cast.enter("jordan", "/account/status");
    await expect(member.getByText("hasn’t made a decision yet", { exact: false })).toBeVisible();
    const staff = await cast.enter("staff-safety", "/admin/cases");
    await staff.getByRole("link", { name: /Possibly under 18 Jordan/ }).click();
    await decide(staff, staff.locator("main"), "Add a note", (dialog) => dialog.getByLabel("Note").fill("The specialist has read the document twice."), "Add the note");
    await expect(staff.getByText("The specialist has read the document twice.")).toBeVisible();

    // Their photographs open for a reason, and close again.
    const address = staff.url();
    await staff.getByRole("link", { name: "Jordan" }).first().click();
    await staff.waitForURL(/\/admin\/members\//);
    await expect(staff.getByRole("img", { name: "Covered photograph" }).first()).toBeVisible();
    await decide(staff, staff.locator("main"), "Look at the photographs", (dialog) => dialog.getByLabel("Why do you need to see it?").fill("Comparing their age with the report"), "Open them");
    await expect(staff.getByRole("img", { name: "Covered photograph" })).toHaveCount(0);

    // Only the specialist can settle an age. The member does one check, although their account is limited.
    await staff.goto(address);
    await decide(staff, staff.locator("main"), "Ask for an identity check", (dialog) => dialog.getByLabel("Your reasons").fill("They look younger than the age they gave."), "Ask for it");
    await expect(staff.getByText("Waiting for their check")).toBeVisible();
    await member.goto("/notifications");
    await member.getByText("Please confirm your age and identity").click();
    await member.waitForURL(/\/welcome\/verify$/);
    await member.goto("/account/status");
    await expect(member.getByText("it needs to be sure of your age and identity", { exact: false })).toBeVisible();
    await member.getByRole("link", { name: "Start the check" }).click();
    await member.waitForURL(/\/welcome\/verify$/);
    await expect(member.getByText("Our safety team needs to be sure of your age", { exact: false })).toBeVisible();
    await member.getByRole("button", { name: "Start the check" }).click();
    await member.waitForURL(/\/demo\/verification\//);
    await member.getByRole("button", { name: /Everything matches/ }).click();
    await member.waitForURL(/\/home$/);
    // Passing doesn't open the account. A person does that, once the case is settled.
    await expect(member.getByText("Our safety team is looking into something.", { exact: false })).toBeVisible();
    await member.goto("/welcome/verify");
    await expect(member).toHaveURL(/\/home$/);
    await staff.goto("/admin/cases");
    await staff.getByRole("link", { name: /Possibly under 18 Jordan .*Check answered/ }).click();
    await expect(staff.getByText("Over 18, and the live picture matched the document.")).toBeVisible();

    const close = () => decide(staff, staff.locator("main"), "Close", (dialog) => dialog.getByLabel("What was found and decided").fill("Eighteen, confirmed by the document and the live picture."), "Close the case");
    await close();
    await member.goto("/notifications");
    await member.getByText("Your account is no longer limited").click();
    await member.waitForURL(/\/home$/);
    await expect(member.getByText("Your account is limited for now")).toHaveCount(0);

    await decide(staff, staff.locator("main"), "Reopen", (dialog) => dialog.getByLabel("Reason").fill("Another report has arrived."), "Reopen it");
    await expect(staff.getByText("Reopened", { exact: true }).first()).toBeVisible();
    await close();
  });
});
