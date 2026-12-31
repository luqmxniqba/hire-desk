import type { Page } from "@playwright/test";
import { answered, expect, picture, test } from "./support";

// A picture that was taken down before is refused, and the browser makes a note of every refusal.
test.use({ tolerated: [/422 \(Unprocessable Entity\) .*\/picture\?/] });

/** Two sample members who suit each other and have not met. One pair for each size of screen. */
const pairs = {
  phone: { first: { key: "saoirse", name: "Saoirse" }, second: { key: "arjun", name: "Arjun" } },
  desktop: { first: { key: "mei", name: "Mei" }, second: { key: "idris", name: "Idris" } },
} as const;

const words = (page: Page, text: string) => page.getByRole("log").getByText(text, { exact: false });
const box = (page: Page, name: string) => page.getByRole("textbox", { name: `Message ${name}` });
async function say(page: Page, name: string, text: string) {
  await box(page, name).fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

test("two people like each other, talk, share a picture, and one of them blocks the other", async ({ cast }, info) => {
  test.setTimeout(150_000);
  const { first, second } = pairs[info.project.name as keyof typeof pairs];
  const a = await cast.enter(first.key, "/settings/privacy");
  const b = await cast.enter(second.key, "/settings/privacy");

  // Read receipts are off until both people want them.
  for (const page of [a, b]) {
    const receipts = page.getByRole("switch", { name: /^Read receipts/ });
    if (!(await receipts.isChecked())) await answered(page, () => receipts.click({ force: true }));
    await page.goto("/discover");
  }

  // A like is quiet: nobody is told who, and it can be taken back.
  const card = a.getByRole("article").filter({ has: a.getByRole("link", { name: new RegExp(`^${second.name}, `) }) });
  await answered(a, () => card.getByRole("button", { name: `Like ${second.name}` }).click());
  await expect(card.getByText("Liked", { exact: true })).toBeVisible();
  await a.goto("/connections?list=sent");
  await expect(a.getByRole("link", { name: new RegExp(second.name) }).first()).toBeVisible();

  // The second like connects them.
  await b.goto("/discover");
  const other = b.getByRole("article").filter({ has: b.getByRole("link", { name: new RegExp(`^${first.name}, `) }) });
  const profile = await other.getByRole("link", { name: new RegExp(`^${first.name}, `) }).getAttribute("href");
  await b.goto(profile!);
  await expect(b.getByRole("heading", { level: 1 })).toContainText(first.name);
  await b.getByRole("button", { name: `Like ${first.name}` }).locator("visible=true").first().click();
  const like = b.getByRole("dialog", { name: `Like ${first.name}` });
  await like.getByRole("button", { name: "Send like" }).click();
  const moment = b.getByRole("dialog", { name: `You and ${first.name}` });
  await expect(moment).toBeVisible();
  await moment.getByRole("link", { name: "Say hello" }).click();
  await b.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  const address = new URL(b.url()).pathname;

  // The other person hears about it without reloading anything.
  await expect(a.getByRole("link", { name: /Messages.*unread|Notifications.*unread/ }).first()).toBeVisible();
  await a.goto(address);
  await expect(a.getByText(/You connected on/)).toBeVisible();

  // Ideas fill the box and send nothing.
  await b.getByRole("button", { name: "Ideas to begin with" }).click();
  const ideas = b.getByRole("dialog", { name: "Somewhere to begin" });
  await expect(ideas.getByText(/No AI model is connected/)).toBeVisible();
  const idea = ideas.getByRole("listitem").first().getByRole("button");
  const chosen = (await idea.textContent())!.trim();
  await idea.click();
  await expect(box(b, first.name)).toHaveValue(chosen);
  await expect(words(b, chosen)).toHaveCount(0);

  // Writing shows, then the words arrive, then they are marked as read.
  await box(b, first.name).fill("");
  await box(b, first.name).pressSequentially("Which bookshop", { delay: 30 });
  await expect(a.getByText(`${second.name} is typing`)).toBeAttached();
  await say(b, first.name, "Which bookshop would you save from a fire?");
  await expect(words(a, "Which bookshop would you save from a fire?")).toBeVisible();
  await say(a, second.name, "The one on the canal. It floats, so it has a head start.");
  await expect(words(b, "It floats, so it has a head start.")).toBeVisible();
  await expect(a.getByRole("log").getByText(/· Read$/)).toBeVisible();

  // Moving elsewhere early makes the writer stop and think, and warns the reader if they go on.
  await say(b, first.name, "Shall we carry on over WhatsApp? It’s easier for me.");
  const nudge = b.getByRole("alert").filter({ hasText: "Before you send this" });
  await expect(nudge).toBeVisible();
  await expect(words(a, "carry on over")).toHaveCount(0);
  await nudge.getByRole("button", { name: "Change it" }).click();
  await expect(box(b, first.name)).toHaveValue("Shall we carry on over WhatsApp? It’s easier for me.");
  await b.getByRole("button", { name: "Send", exact: true }).click();
  await nudge.getByRole("button", { name: "Send it anyway" }).click();
  await expect(words(a, "Shall we carry on over WhatsApp?")).toBeVisible();
  await expect(a.getByText(/Moving to another app early on is common in scams/)).toBeVisible();

  // Asking for money goes no further until a person has read it, and the writer is told so.
  await say(b, first.name, "Could you lend me £500 until Friday? I will pay you back.");
  await expect(b.getByText(`Our safety team is checking this message. ${first.name} hasn’t received it.`)).toBeVisible();
  await say(b, first.name, "My cousin has the same keyring. Small world.");
  await expect(words(a, "Small world.")).toBeVisible();
  await expect(words(a, "lend me")).toHaveCount(0);
  if (info.project.name === "desktop") {
    // The checks are cautious. When a person finds there was nothing in it, the message arrives after all.
    const staff = await cast.enter("staff-moderator", "/admin/messages");
    await staff.getByRole("listitem").filter({ hasText: `From ${second.name}` }).getByRole("button", { name: "Deliver it" }).click();
    const release = staff.getByRole("dialog", { name: "Deliver this message" });
    await release.getByLabel("Reason").fill("They have met, and it is a joke between them.");
    await release.getByRole("button", { name: "Deliver it" }).click();
    await expect(release).toBeHidden();
    await expect(words(a, "Could you lend me £500")).toBeVisible();
  }

  // A picture arrives covered. One that opens once is gone after that.
  const file = await picture(b);
  await b.getByRole("button", { name: "More", exact: true }).click();
  await b.getByRole("menuitem", { name: "Share a picture" }).click();
  const share = b.getByRole("dialog", { name: "Share a picture" });
  await share.locator("input[type=file]").setInputFiles(file);
  await share.getByText(`Let ${first.name} open it once`).click();
  await share.getByRole("button", { name: "Send picture" }).click();
  await expect(share).toBeHidden({ timeout: 20_000 });
  await expect(a.getByText(`A picture from ${second.name}`)).toBeVisible();
  await expect(a.getByRole("log").getByRole("img")).toHaveCount(0);
  await a.getByRole("button", { name: "Open once" }).click();
  const shown = a.getByRole("dialog", { name: `A picture from ${second.name}` });
  await expect(shown.getByRole("img")).toBeVisible();
  await expect.poll(() => shown.getByRole("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(300);
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(a.getByRole("log").getByText("Opened", { exact: true })).toBeVisible();
  await expect(b.getByRole("log").getByText("Opened", { exact: true })).toBeVisible();
  // It stays that way when something else arrives while its thirty seconds are still running.
  await say(b, first.name, "Did you spot the heron?");
  await expect(words(a, "Did you spot the heron?")).toBeVisible();
  await expect(a.getByRole("log").getByText("Opened", { exact: true })).toBeVisible();
  await expect(a.getByRole("button", { name: "Open once" })).toHaveCount(0);

  // One message is reported, without blocking anybody. When a person removes it, it goes while they watch.
  await a.getByRole("log").locator("[class*='group/message']").filter({ hasText: "Small world." }).getByRole("button", { name: "Options for this message" }).click();
  await a.getByRole("menuitem", { name: "Report message" }).click();
  const report = a.getByRole("dialog");
  await report.getByText("Something else", { exact: true }).click();
  await report.getByRole("button", { name: "Continue" }).click();
  await report.getByRole("switch", { name: `Block ${second.name} too` }).click({ force: true });
  await report.getByRole("button", { name: "Send report" }).click();
  await expect(report.getByText(/^Your reference is /)).toBeVisible();
  await report.getByRole("button", { name: "Done" }).click();
  const reviewer = await cast.enter("staff-moderator", "/admin/cases");
  await reviewer.getByRole("link", { name: new RegExp(`Something else ${second.name} `) }).click();
  await reviewer.getByRole("button", { name: "Remove the message" }).click();
  const removal = reviewer.getByRole("dialog", { name: "Remove this message" });
  await removal.getByLabel("Your reasons").fill("Asked for by both of them.");
  await removal.getByRole("button", { name: "Remove it" }).click();
  await expect(removal).toBeHidden();
  await expect(reviewer.getByText("No longer shown", { exact: true })).toBeVisible();
  await expect(words(a, "Small world.")).toHaveCount(0);
  await expect(words(b, "Small world.")).toHaveCount(0);
  await expect(words(b, "This message was removed.")).toBeVisible();

  // An intimate picture is different. Whoever is in it only has to say so, and it can’t come back.
  const intimate = await picture(b);
  const send = async () => {
    await b.getByRole("button", { name: "More", exact: true }).click();
    await b.getByRole("menuitem", { name: "Share a picture" }).click();
    await share.locator("input[type=file]").setInputFiles(intimate);
    await share.getByRole("button", { name: "Send picture" }).click();
  };
  await send();
  await expect(share).toBeHidden({ timeout: 20_000 });
  const bubble = a.getByRole("log").locator("[class*='group/message']").filter({ has: a.getByRole("button", { name: /^(Show|Open|Uncover)/ }) }).last();
  await bubble.getByRole("button", { name: "Options for this message" }).click();
  await a.getByRole("menuitem", { name: "Report message" }).click();
  await report.getByText("Intimate images shared or threatened", { exact: true }).click();
  await report.getByRole("button", { name: "Continue" }).click();
  await report.getByText("Yes", { exact: true }).click();
  await expect(report.getByText(/within 48 hours at the most, along with every copy/)).toBeVisible();
  await report.getByRole("switch", { name: `Block ${second.name} too` }).click({ force: true });
  await report.getByRole("button", { name: "Send report" }).click();
  await expect(report.getByText("Please accept this to continue.")).toBeVisible();
  await report.getByText(/It’s an intimate picture, the person in it never agreed/).click();
  await report.getByRole("button", { name: "Send report" }).click();
  await expect(report.getByText(/We take intimate pictures down as soon as we can/)).toBeVisible();
  await report.getByRole("button", { name: "Done" }).click();
  await reviewer.goto("/admin/cases");
  await reviewer.getByRole("link", { name: new RegExp(`Intimate image abuse ${second.name} .*Take down: \\d+ h left`) }).click();
  await expect(reviewer.getByText("They say the picture is of them", { exact: false })).toBeVisible();
  await reviewer.getByRole("button", { name: "Remove the message" }).click();
  await expect(removal.getByText("Every copy on Escarla comes down with it", { exact: false })).toBeVisible();
  await removal.getByLabel("Your reasons").fill("It is them, and they never agreed to it.");
  await removal.getByRole("button", { name: "Remove it" }).click();
  await expect(removal).toBeHidden();
  await expect(reviewer.getByText("It can’t be uploaded again.", { exact: false })).toBeVisible();
  await expect(words(b, "This message was removed.")).toHaveCount(2);
  await send();
  await expect(share.getByText(/We can’t accept this picture, because it was taken down before/)).toBeVisible({ timeout: 20_000 });
  await share.getByRole("button", { name: "Close", exact: true }).click();
  await a.goto("/notifications");
  await expect(a.getByText("We’ve taken down the picture you told us about")).toBeVisible();
  await a.goto(address);

  // Archiving tidies it away until the next message.
  await a.getByRole("button", { name: "Options for this conversation" }).click();
  await a.getByRole("menuitem", { name: "Archive" }).click();
  await a.waitForURL(/\/messages$/);
  await expect(a.getByRole("button", { name: "Archived (1)" })).toBeVisible();
  await say(b, first.name, "Still there?");
  await expect(a.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: /Still there\?/ })).toBeVisible();

  // Blocking closes everything at once, in both directions.
  await a.goto(address);
  await a.getByRole("button", { name: "Options for this conversation" }).click();
  await a.getByRole("menuitem", { name: `Block ${second.name}` }).click();
  await a.getByRole("alertdialog").or(a.getByRole("dialog")).getByRole("button", { name: "Block", exact: true }).click();
  await a.waitForURL(/\/messages$/);
  await expect(a.getByRole("link", { name: /Still there/ })).toHaveCount(0);
  await b.goto(address);
  await expect(b.getByRole("heading", { name: "This conversation has ended." })).toBeVisible();
  await b.goto(profile!);
  await expect(b.getByRole("heading", { name: "This profile isn’t available" })).toBeVisible();

  // And it can be undone from Settings, without putting them back together.
  await a.goto("/settings/privacy");
  await a.getByRole("listitem").filter({ hasText: second.name }).getByRole("button", { name: "Unblock" }).click();
  await expect(a.getByText(`${second.name} is unblocked.`, { exact: false })).toBeVisible();
  await b.goto(address);
  await expect(b.getByRole("heading", { name: "This conversation has ended." })).toBeVisible();
});

test.describe("when the connection goes just after something has arrived", () => {
  test.skip(({ isMobile }) => !isMobile, "Telephones lose their connection, and once is enough.");
  test.use({ tolerated: [/ERR_CONNECTION_RESET/] });

  test("sending it again doesn’t send it twice", async ({ cast }) => {
    const page = await cast.enter("rafael", "/messages");
    await page.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: /Imogen/ }).click();
    await expect(box(page, "Imogen")).toBeVisible();
    /** Lets the next one through to the server, and loses the answer on its way back. */
    const lose = async (path: RegExp) => {
      let done = false;
      await page.route(path, async (route) => {
        if (done || route.request().method() !== "POST") return route.fallback();
        done = true;
        await route.fetch();
        await route.abort("connectionreset");
      });
    };

    const pictures = page.getByRole("log").getByRole("img");
    await expect(pictures.first()).toBeVisible();
    const before = await pictures.count();
    await lose(/\/picture\?/);
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Share a picture" }).click();
    const share = page.getByRole("dialog", { name: "Share a picture" });
    await share.locator("input[type=file]").setInputFiles(await picture(page));
    await share.getByRole("button", { name: "Send picture" }).click();
    await expect(share.getByRole("alert")).toHaveText("Something went wrong on our side", { timeout: 20_000 });
    await share.getByRole("button", { name: "Send picture" }).click();
    await expect(share).toBeHidden({ timeout: 20_000 });
    await expect(pictures).toHaveCount(before + 1);

    // A message is found again as soon as the page hears from the server, whether or not anybody presses "Try again".
    await lose(/\/messages\//);
    await say(page, "Imogen", "The café has moved the parasols. I take it as a good sign.");
    await expect(words(page, "I take it as a good sign.")).toBeVisible();
    await page.reload();
    await expect(words(page, "I take it as a good sign.")).toHaveCount(1);
    await expect(pictures).toHaveCount(before + 1);
    await expect(page.getByText("Not sent")).toHaveCount(0);
  });
});

test("a phone at the plain address of a computer nearby can do the same", async ({ cast }, info) => {
  test.skip(info.project.name !== "phone", "A telephone is what people try it on.");
  const page = await cast.enter("sebastian", "/messages");
  // Browsers leave these two out unless the address begins with https or is the device itself.
  await page.addInitScript(() => {
    Reflect.deleteProperty(Crypto.prototype, "randomUUID");
    Reflect.deleteProperty(Navigator.prototype, "clipboard");
  });
  await page.reload();
  expect(await page.evaluate(() => "randomUUID" in crypto || "clipboard" in navigator)).toBe(false);
  await page.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: /Imogen/ }).click();
  await say(page, "Imogen", "Is the rose garden open in January?");
  const line = page.getByRole("log").locator("[class*='group/message']").filter({ hasText: "rose garden" });
  await expect(line).toBeVisible();
  await line.getByRole("button", { name: "Options for this message" }).click();
  await page.getByRole("menuitem", { name: "Copy text" }).click();
  await expect(page.getByText("Copied", { exact: true })).toBeVisible();
  await box(page, "Imogen").focus();
  await page.keyboard.press("ControlOrMeta+V");
  await expect(box(page, "Imogen")).toHaveValue("Is the rose garden open in January?");

  await page.goto("/profile/edit/photographs");
  await expect(page.getByText("1 of 10", { exact: true })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(await picture(page));
  await expect(page.getByText("2 of 10", { exact: true })).toBeVisible({ timeout: 20_000 });
});

test("likes, saves and passes can all be changed", async ({ cast }, info) => {
  const page = await cast.enter(info.project.name === "phone" ? "camille" : "helena", "/discover");
  const card = page.getByRole("article").first();
  const name = (await card.getByRole("link").first().textContent())!.split(",")[0]!;
  await card.getByRole("button", { name: `Like ${name}` }).click();
  await card.getByRole("button", { name: "Take back your like" }).click();
  await expect(page.getByText("Like taken back.")).toBeVisible();
  await expect(card.getByRole("button", { name: `Like ${name}` })).toBeVisible();

  await card.getByRole("button", { name: `More options for ${name}` }).click();
  await answered(page, () => page.getByRole("menuitem", { name: "Save for later" }).click());
  await page.goto("/connections?list=saved");
  await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
  await page.goto("/discover");
  await card.getByRole("button", { name: `More options for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Not for me" }).click();
  await card.getByRole("button", { name: "Undo" }).click();
  await expect(card.getByRole("button", { name: `Like ${name}` })).toBeVisible();
});

test("people can be met one at a time, and narrowed down", async ({ cast }, info) => {
  const phone = info.project.name === "phone";
  const page = await cast.enter(phone ? "camille" : "helena", "/discover?view=one");
  await expect(page.getByText(/^1 of \d+$/)).toBeVisible();
  if (phone) await page.getByRole("region", { name: "Introductions, one at a time" }).getByRole("list").first().evaluate((strip) => strip.scrollBy(strip.clientWidth, 0));
  else await page.getByRole("button", { name: "Next person" }).click();
  await expect(page.getByText(/^2 of \d+$/)).toBeVisible();
  if (!phone) {
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByText(/^1 of \d+$/)).toBeVisible();
  }

  await page.goto("/discover");
  await page.getByRole("button", { name: "Filter" }).click();
  const panel = page.getByRole("dialog", { name: "Narrow it down" });
  await panel.getByText("Only people who joined in the last month").click();
  await panel.getByRole("button", { name: "Show people" }).click();
  await expect(page).toHaveURL(/recent|new|joined/);
  await expect(page.getByRole("button", { name: /filter/i })).toBeVisible();
});

test("an idea for somewhere to meet fills the box, and nothing more", async ({ cast }) => {
  const page = await cast.enter("james", "/places");
  await expect(page.getByRole("navigation", { name: "For you and" }).getByRole("link", { name: "Clara" })).toHaveAttribute("aria-current", "true");
  const title = await page.getByRole("main").getByRole("heading", { level: 2 }).first().textContent();
  await page.getByRole("link", { name: "Mention it to Clara" }).first().click();
  await page.waitForURL(/\/messages\/[0-9a-f-]{36}/);
  await expect(box(page, "Clara")).toHaveValue(new RegExp(title!.slice(1)));
  await expect(page.getByRole("log").getByText(title!.slice(1), { exact: false })).toHaveCount(0);

  // Without a provider connected, translation says so instead of pretending.
  const before = await box(page, "Clara").inputValue();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Translate my message" }).click();
  await expect(page.getByText("this version isn’t connected to one", { exact: false })).toBeVisible();
  await expect(box(page, "Clara")).toHaveValue(before);
});
