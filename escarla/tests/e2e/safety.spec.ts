import { answered, expect, test } from "./support";

/** Somebody who reports, and the person they report. One pair for each size of screen. */
const pairs = {
  phone: { reporter: "imogen", subject: "rafael", name: "Rafael" },
  desktop: { reporter: "adaeze", subject: "theo", name: "Theo" },
} as const;

test("a report is read by a person, who decides, and a different person hears the appeal", async ({ cast }, info) => {
  test.setTimeout(150_000);
  const { reporter, subject, name } = pairs[info.project.name as keyof typeof pairs];
  const words = "They kept asking where I live after I said no.";

  // The person who reports is told what happens next, and never sees the other person again.
  const from = await cast.enter(reporter, "/messages");
  await from.getByRole("link", { name: new RegExp(name) }).first().click();
  await from.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  await from.getByRole("button", { name: "Options for this conversation" }).click();
  await from.getByRole("menuitem", { name: `Report ${name}` }).click();
  const report = from.getByRole("dialog");
  await report.getByText("Someone is in danger", { exact: true }).click();
  await expect(report.getByText(/If anyone is in danger now, call 999 first/)).toBeVisible();
  await report.getByText("Harassment or threats", { exact: true }).click();
  await report.getByRole("button", { name: "Continue" }).click();
  await report.getByLabel(/Tell us more/).fill(words);
  await expect(report.getByRole("switch", { name: `Block ${name} too` })).toBeChecked();
  await report.getByRole("button", { name: "Send report" }).click();
  const receipt = report.getByText(/^Your reference is /);
  await expect(receipt).toBeVisible();
  const reference = /reference is ([A-Z0-9-]+)\./.exec((await receipt.textContent())!)![1]!;
  await report.getByRole("button", { name: "Done" }).click();
  await from.goto("/messages");
  await expect(from.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  await from.goto("/support");
  await expect(from.getByText(/^Harassment or threats, /)).toBeVisible();

  // A reviewer takes the case and has to say why before opening what was said in private.
  const safety = await cast.enter("staff-safety", "/admin/cases");
  await safety.getByRole("link", { name: new RegExp(`Harassment or threats ${name} `) }).click();
  await expect(safety.getByText(words)).toBeVisible();
  const address = safety.url();
  await answered(safety, () => safety.getByRole("button", { name: "Take the case" }).click());
  await safety.getByRole("button", { name: "Open the evidence" }).click();
  const evidence = safety.getByRole("dialog", { name: "Evidence" });
  await evidence.getByRole("button", { name: "Open", exact: true }).click();
  await expect(evidence.getByRole("alert")).toBeVisible();
  await evidence.getByLabel("Why do you need to see it?").fill(`Reading what was reported under ${reference}`);
  await evidence.getByRole("button", { name: "Open", exact: true }).click();
  await expect(evidence.getByText("A sealed copy, made when the report was sent.", { exact: false })).toBeVisible();
  await expect(evidence.getByRole("listitem").first()).toBeVisible();
  await safety.keyboard.press("Escape");

  await safety.getByRole("button", { name: "Act on the account" }).click();
  const decision = safety.getByRole("dialog", { name: `A decision about ${name}` });
  await decision.getByLabel("What should happen").selectOption({ label: "Suspend the account" });
  await decision.getByLabel("For how many days").fill("7");
  await decision.getByLabel(`What ${name} will read`).fill("You kept asking somebody where they live after they said no. That breaks our rule about asking first.");
  await decision.getByLabel("Your reasons").fill("Repeated requests for a home address after a refusal.");
  await decision.getByRole("button", { name: "Suspend the account" }).click();
  await expect(decision).toBeHidden();
  await safety.getByRole("button", { name: "Close", exact: true }).first().click();
  const close = safety.getByRole("dialog", { name: "Close this case" });
  await close.getByLabel("What was found and decided").fill("Evidence supports the report. Suspended for a week.");
  await close.getByRole("button", { name: "Close the case" }).click();
  await expect(close).toBeHidden();

  // The person who reported learns that it is finished, and not what was decided.
  await from.goto("/support");
  await expect(from.getByRole("listitem").filter({ hasText: /^Harassment or threats, / })).toContainText("Closed");

  // The person it is about can read why, can still reach us, and can ask for somebody else to look.
  const about = await cast.enter(subject);
  await expect(about.getByRole("heading", { name: /^Your account is suspended until / })).toBeVisible();
  await expect(about.getByText("You kept asking somebody where they live", { exact: false })).toBeVisible();
  await about.goto("/discover");
  await expect(about).toHaveURL(/\/account\/status$/);
  await about.getByText("Ask for a second look").first().click();
  await about.getByLabel("What should we know?").fill("I was asking which side of the city they live on, to choose a restaurant halfway. I should have said so.");
  await about.getByRole("button", { name: "Send appeal" }).click();
  await expect(about.getByText("Your appeal is with a reviewer.", { exact: false })).toBeVisible();

  // Whoever decided the first time cannot decide again.
  await safety.goto("/admin/appeals");
  const own = safety.getByRole("listitem").filter({ hasText: `${name} says` });
  await expect(own.getByText("You made this decision, so somebody else has to decide the appeal.")).toBeVisible();
  await expect(own.getByRole("button", { name: "Decide" })).toHaveCount(0);
  const owner = await cast.enter("staff-owner", "/admin/appeals");
  await owner.getByRole("listitem").filter({ hasText: `${name} says` }).getByRole("button", { name: "Decide" }).click();
  const second = owner.getByRole("dialog", { name: "Decide this appeal" });
  await second.getByLabel("The first decision").selectOption({ label: "Is reversed, and any limit ends now" });
  await second.getByLabel("Why").fill("The messages fit what you told us, so we’ve ended the suspension.");
  await second.getByRole("button", { name: "Send the decision" }).click();
  await expect(second).toBeHidden();
  await about.goto("/home");
  await expect(about).toHaveURL(/\/home$/);
  await about.goto("/account/status");
  await expect(about.getByText("Your appeal was successful and the decision has been reversed.")).toBeVisible();
  await expect(about.getByText("The messages fit what you told us, so we’ve ended the suspension.")).toBeVisible();

  // All of it is on the record, and the record has not been altered.
  await owner.goto("/admin/audit");
  await expect(owner.getByText(new RegExp(`Reading what was reported under ${reference}`)).first()).toBeVisible();
  await owner.goto(address);
  await expect(owner.getByText("Suspended for a week.", { exact: false })).toBeVisible();
});

test("somebody without an account can report something too", async ({ cast }, info) => {
  const page = await cast.visitor();
  await page.goto("/contact?topic=report");
  await page.getByLabel("Your name").fill("Jo");
  await page.getByLabel("Email address").fill(`jo-${info.project.name}@example.test`);
  await page.getByLabel("What it’s about").selectOption({ label: "I want to report something and don’t have an account" });
  await page.getByLabel("What’s happening?").selectOption({ label: "Stolen photographs" });
  await page.getByLabel("Message").fill("A profile called Marcus uses pictures of my brother, who has never joined.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/^Your reference is /)).toBeVisible();
  const reference = /reference is ([A-Z0-9-]+)/.exec((await page.getByText(/Your reference is /).textContent())!)![1]!;

  const support = await cast.enter("staff-support", "/admin/support");
  await expect(support.getByText(reference).first()).toBeVisible();
});

test("an emergency reaches the people who can act on it, wherever they are", async ({ cast }) => {
  const page = await cast.visitor();
  await page.goto("/contact?topic=report");
  await page.getByLabel("Your name").fill("Alex");
  await page.getByLabel("Email address").fill("alex@example.test");
  await page.getByLabel("What it’s about").selectOption({ label: "I want to report something and don’t have an account" });
  await page.getByLabel("What’s happening?").selectOption({ label: "Someone is in danger" });
  const words = `My sister met someone from here and hasn’t come home. ${Date.now()}`;
  await page.getByLabel("Message").fill(words);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/^Your reference is /)).toBeVisible();

  const lead = await cast.enter("staff-safety", "/demo/mailbox");
  const email = lead.locator("details").filter({ hasText: "Escarla emergency" }).first();
  await email.locator("summary").click();
  await expect(email).not.toContainText("sister");
  const address = /\/admin\/cases\/[0-9a-f-]{36}/.exec((await email.textContent())!)![0];
  await lead.goto(address);
  await expect(lead.getByText("Emergency: do this first")).toBeVisible();
  await expect(lead.getByText("Team told")).toBeVisible();
});
