import { addressOf, answered, expect, test } from "./support";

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

  // A question goes to the person who reported, who reads and answers it in Support.
  const person = reporter[0]!.toUpperCase() + reporter.slice(1);
  await safety.getByRole("button", { name: `Write to ${person}` }).click();
  const letter = safety.getByRole("dialog", { name: `Write to ${person}` });
  await letter.getByLabel("Your message").fill("Thank you for telling us. Does this person know where you live?");
  await letter.getByRole("button", { name: "Send it" }).click();
  await expect(letter).toBeHidden();
  await from.goto("/notifications");
  await from.getByText("We’ve written to you").first().click();
  await expect(from.getByText("Does this person know where you live?", { exact: false })).toBeVisible();
  await from.getByLabel("Your reply").fill("No. I only ever said which city.");
  await from.getByRole("button", { name: "Send reply" }).click();
  await expect(from.getByText("I only ever said which city.", { exact: false })).toBeVisible();
  await safety.goto("/admin/cases");
  await expect(safety.getByRole("link", { name: new RegExp(`Harassment or threats ${name} .*New message`) })).toBeVisible();
  await safety.goto(address);
  await expect(safety.getByText("I only ever said which city.", { exact: false })).toBeVisible();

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

  // They can say that we got it wrong, and then somebody else has to look.
  await from.getByRole("link", { name: /^Harassment or threats, / }).click();
  await expect(from.getByText("Somebody who wasn’t involved will read it", { exact: false })).toBeVisible();
  await from.getByLabel("Your reply").fill("It has happened to a friend of mine too.");
  await from.getByRole("button", { name: "Send reply" }).click();
  await expect(from.getByText("It has happened to a friend of mine too.")).toBeVisible();
  await safety.reload();
  await expect(safety.getByText("Asked to look again")).toBeVisible();
  await expect(safety.getByRole("button", { name: "Take the case" })).toHaveCount(0);
  const other = await cast.enter("staff-owner", new URL(address).pathname);
  await answered(other, () => other.getByRole("button", { name: "Take the case" }).click());
  await other.getByRole("button", { name: "Close", exact: true }).first().click();
  const again = other.getByRole("dialog", { name: "Close this case" });
  await again.getByLabel("What was found and decided").fill("Read again from the start. The suspension is the right answer.");
  await again.getByRole("button", { name: "Close the case" }).click();
  await expect(again).toBeHidden();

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
  const owner = other;
  await owner.goto("/admin/appeals");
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
  // As the form puts it, and as the list of cases does.
  const [matter, listed] = info.project.name === "phone" ? ["Stolen photographs", "Stolen photographs"] : ["Pretending to be someone else", "Impersonation"];
  await page.goto("/contact?topic=report");
  await page.getByLabel("Your name").fill("Jo");
  await page.getByLabel("Email address").fill(`jo-${info.project.name}@example.test`);
  await page.getByLabel("What it’s about").selectOption({ label: "I want to report something and don’t have an account" });
  await page.getByLabel("What’s happening?").selectOption({ label: matter! });
  await page.getByLabel("Message").fill("A profile called Clara uses pictures of my sister, who has never joined.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/^Your reference is /)).toBeVisible();
  const reference = /reference is ([A-Z0-9-]+)/.exec((await page.getByText(/Your reference is /).textContent())!)![1]!;

  // The safety team finds it among the cases, says who it is about, and answers by email.
  const staff = await cast.enter("staff-moderator", "/admin/cases");
  await staff.getByRole("link", { name: new RegExp(`${listed} Nobody named`) }).click();
  await expect(staff.getByText("A profile called Clara uses pictures of my sister", { exact: false })).toBeVisible();
  await staff.getByRole("button", { name: "Say who it’s about" }).click();
  const naming = staff.getByRole("dialog", { name: "Say who it’s about" });
  await naming.getByLabel(/^Email address/).fill("nobody@example.test");
  await naming.getByLabel("How you know").fill("The photographs and the first name match.");
  await naming.getByRole("button", { name: "Name them" }).click();
  await expect(naming.getByRole("alert").filter({ hasText: /\w/ }).first()).toBeVisible();
  await naming.getByLabel(/^Email address/).fill(addressOf("clara"));
  await naming.getByRole("button", { name: "Name them" }).click();
  await expect(naming).toBeHidden();
  await expect(staff.getByRole("link", { name: "Clara" })).toBeVisible();
  const words = "Could you send us one of the originals?";
  await staff.getByRole("button", { name: "Write to Jo" }).click();
  const letter = staff.getByRole("dialog", { name: "Write to Jo" });
  await letter.getByLabel("Your message").fill(words);
  await letter.getByRole("button", { name: "Send it" }).click();
  await expect(letter).toBeHidden();
  await expect(staff.getByText(words)).toBeVisible();

  // The link in that email leads back to the same case, for whoever has the same address.
  const again = async (email: string, text: string) => {
    await page.goto(`/contact?reference=${reference}`);
    await expect(page.getByText(`This adds to ${reference}.`, { exact: false })).toBeVisible();
    await page.getByLabel("Your name").fill("Jo");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Message").fill(text);
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("heading", { name: "Thank you. We have your message." })).toBeVisible();
    await expect(page.getByText(/Your reference is/)).toHaveCount(0);
  };
  await again(`jo-${info.project.name}@example.test`, "Yes. They are on her own page, from 2019.");
  await again(`somebody-else-${info.project.name}@example.test`, "Please tell me everything you have about this.");
  await staff.reload();
  await expect(staff.getByText("They are on her own page, from 2019.", { exact: false })).toBeVisible();
  await expect(staff.getByText("Please tell me everything", { exact: false })).toHaveCount(0);
});

test("a question that is really about somebody’s safety leaves Support", async ({ cast }, info) => {
  const page = await cast.visitor();
  const name = `Robin ${info.project.name}`;
  const matter = info.project.name === "phone" ? "Harassment or threats" : "Hate or discrimination";
  await page.goto("/contact");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email address").fill(`robin-${info.project.name}@example.test`);
  await page.getByLabel("What it’s about").selectOption({ index: 1 });
  await page.getByLabel("Message").fill("I can’t get back into my account, and a man I met on it keeps waiting outside my work.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/^Your reference is /)).toBeVisible();

  const support = await cast.enter("staff-support", "/admin/support");
  await support.getByRole("link", { name: new RegExp(name) }).click();
  await support.getByRole("button", { name: "Pass to the safety team" }).click();
  const pass = support.getByRole("dialog", { name: "Pass this to the safety team" });
  await pass.getByLabel("What it’s about").selectOption({ label: matter });
  await pass.getByLabel("What they should know").fill("They need the account back as well. I can do that part.");
  await pass.getByRole("button", { name: "Pass it on" }).click();
  await support.waitForURL(/\/admin\/support$/);
  await expect(support.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);

  const safety = await cast.enter("staff-safety", "/admin/cases");
  await safety.getByRole("link", { name: new RegExp(`${matter} Nobody named`) }).click();
  await expect(safety.getByText("keeps waiting outside my work", { exact: false })).toBeVisible();
  await expect(safety.getByRole("button", { name: `Write to ${name}` })).toBeVisible();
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
