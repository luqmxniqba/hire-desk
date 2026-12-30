import type { Page } from "@playwright/test";
import { answered, authenticatorCode, finishSetUp, picture } from "../e2e/support";
import { expect, idOf, invent, letter, letTokenLapse, query, register, settings, settleIn, test } from "./support";

const words = (page: Page, text: string) => page.getByRole("log").getByText(text, { exact: false });
const box = (page: Page, name: string) => page.getByRole("textbox", { name: `Message ${name}` });
async function say(page: Page, name: string, text: string) {
  await box(page, name).fill(text);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

/** Settles once Supabase has let the page into a private channel, or turned it away. */
const joined = (page: Page, topic: string) =>
  new Promise<void>((resolve, reject) =>
    page.on("websocket", (socket) =>
      socket.on("framereceived", ({ payload }) => {
        const text = String(payload);
        if (!text.includes(`"realtime:${topic}"`)) return;
        if (text.includes('"status":"error"')) reject(new Error(text));
        if (text.includes('"status":"ok"') && text.includes("postgres_changes")) resolve();
      }),
    ),
  );

test("the first owner approves two photographs, and the two people meet and talk", async ({ cast }) => {
  test.setTimeout(240_000);
  const [owner, ada, ben] = [invent("Alex"), invent("Adelaide"), invent("Benedict")];
  // Whoever an earlier run against the same server left behind.
  await query("delete from app.staff");
  await query("delete from auth.users where id in (select user_id from app.profiles where display_name = any($1))", [[ada.name, ben.name]]);
  const [staff, a, b] = [await cast.visitor(), await cast.visitor(), await cast.visitor()];
  await Promise.all([
    register(staff, owner),
    register(a, ada).then(() => settleIn(a, ada, "Woman", "Men")),
    register(b, ben).then(() => settleIn(b, ben, "Man", "Women")),
  ]);

  // Administration does not exist for anybody until somebody with the database says who owns it.
  expect((await staff.request.get("/admin")).status()).toBe(404);
  await query("select app.make_first_owner($1, $2)", [owner.email, "Alex Reed"]);
  await staff.goto("/admin");
  await expect(staff).toHaveURL(/\/admin\/two-step$/);
  await expect(staff.getByRole("heading", { name: "Two-step sign-in comes first" })).toBeVisible();
  await staff.goto("/admin/members");
  await expect(staff).toHaveURL(/\/admin\/two-step$/);
  await staff.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const dialog = staff.getByRole("dialog");
  await dialog.getByLabel("Enter your password to begin").fill(owner.secret);
  await dialog.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const { secret } = await finishSetUp(staff);
  await staff.waitForURL(/\/admin$/);

  // Photographs wait for a person, who sees them only once the review has begun.
  await a.goto("/discover");
  await expect(a.getByRole("link", { name: /^Benedict, / })).toHaveCount(0);
  await staff.goto("/admin/photographs");
  await answered(staff, () => staff.getByRole("button", { name: "Begin the review" }).click());
  for (const { name } of [ada, ben]) {
    const photo = staff.getByRole("listitem").filter({ hasText: name });
    await expect.poll(() => photo.getByRole("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(100);
    await photo.getByRole("button", { name: "Approve" }).click();
    await expect(photo).toHaveCount(0);
  }

  const sockets: string[] = [];
  a.on("websocket", (socket) => sockets.push(new URL(socket.url()).host));
  const like = async (page: Page, name: string) => {
    await page.goto("/discover");
    const card = page.getByRole("article").filter({ has: page.getByRole("link", { name: new RegExp(`^${name}, `) }) });
    await expect.poll(() => card.locator("img").first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(100);
    await answered(page, () => card.getByRole("button", { name: `Like ${name}` }).click());
  };
  await like(a, ben.name);
  await like(b, ada.name);
  await b.getByRole("dialog", { name: "You and Adelaide" }).getByRole("link", { name: "Say hello" }).click();
  await b.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  const address = new URL(b.url()).pathname;

  // Word of it arrives through Supabase, straight to the page, with nothing reloaded.
  await expect(a.getByRole("link", { name: /Messages.*unread|Notifications.*unread/ }).first()).toBeVisible();
  expect(sockets).toContain(new URL(settings().supabaseUrl).host);

  const listening = joined(a, `conversation:${address.split("/").at(-1)}`);
  await a.goto(address);
  await listening;
  await box(b, ada.name).pressSequentially("Which bookshop", { delay: 40 });
  await expect(a.getByText("Benedict is typing")).toBeAttached();
  await say(b, ada.name, "Which bookshop would you save from a fire?");
  await expect(words(a, "Which bookshop would you save from a fire?")).toBeVisible();
  await say(a, ben.name, "The one on the canal. It floats, so it has a head start.");
  await expect(words(b, "It floats, so it has a head start.")).toBeVisible();

  // What they wrote is sealed where it is kept.
  const rows = await query<{ row: string }>("select to_jsonb(m)::text as row from app.messages m join app.conversations c on c.id = m.conversation_id where c.id = $1", [address.split("/").at(-1)]);
  expect(rows.length).toBeGreaterThanOrEqual(2);
  for (const { row } of rows) expect(row).not.toMatch(/bookshop|canal/);

  // A picture that opens once is kept in private storage, and its file goes with the next clean-up.
  await b.getByRole("button", { name: "More", exact: true }).click();
  await b.getByRole("menuitem", { name: "Share a picture" }).click();
  const share = b.getByRole("dialog", { name: "Share a picture" });
  await share.locator("input[type=file]").setInputFiles(await picture(b));
  await share.getByText("Let Adelaide open it once").click();
  await share.getByRole("button", { name: "Send picture" }).click();
  await expect(share).toBeHidden({ timeout: 20_000 });
  await a.getByRole("button", { name: "Open once" }).click();
  const shown = a.getByRole("dialog", { name: "A picture from Benedict" });
  await expect.poll(() => shown.getByRole("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(300);
  await shown.getByRole("button", { name: "Close" }).click();
  await expect(b.getByRole("log").getByText("Opened", { exact: true })).toBeVisible();

  // Somebody without an account says that a photograph here is an intimate picture of them. It goes, and they hear.
  const jo = await cast.visitor();
  const email = invent("Jo").email;
  await jo.goto("/contact?topic=intimate");
  await jo.getByText("Yes", { exact: true }).click();
  await jo.getByText(/It’s an intimate picture, the person in it never agreed/).click();
  await jo.getByLabel("Your name").fill("Jo");
  await jo.getByLabel("Email address").fill(email);
  await jo.getByLabel("Where is it, and what does it show?").fill("Benedict, in London. The first photograph is of me.");
  await jo.getByRole("button", { name: "Send message" }).click();
  await expect(jo.getByText(/We take intimate pictures down as soon as we can, and within 48 hours at the most/)).toBeVisible();
  const [{ id: benedict } = { id: "" }] = await query<{ id: string }>("select user_id as id from app.profiles where display_name = $1", [ben.name]);
  await staff.goto("/admin/cases");
  await staff.getByRole("link", { name: /Intimate image abuse Nobody named .*Take down: \d+ h left/ }).click();
  await staff.getByRole("button", { name: "Say who it’s about" }).click();
  await dialog.getByLabel(/^Email address/).fill(`http://localhost/admin/members/${benedict}`);
  await dialog.getByLabel("How you know").fill("The name and the city match.");
  await dialog.getByRole("button", { name: "Name them" }).click();
  await staff.getByRole("button", { name: "Look at the photographs" }).click();
  await dialog.getByRole("textbox").fill("Finding the one they mean.");
  await dialog.getByRole("button", { name: /^(Look|Open)/ }).click();
  await staff.getByRole("button", { name: "Take down" }).first().click();
  await dialog.getByLabel("What they will read").selectOption({ index: 1 });
  await dialog.getByLabel("Your reasons").fill("It is them, and they never agreed to it.");
  await dialog.getByRole("button", { name: "Take it down" }).click();
  await expect(staff.getByText("No longer shown", { exact: true })).toBeVisible();
  // The first email said that the message had arrived.
  const told = await letter(email, 2);
  expect(told.subject).toBe("We’ve done what you asked");
  expect(told.text).toMatch(/no longer on Escarla[\s\S]*\/contact\?reference=EH-\d+/);
  expect(told.text).not.toMatch(/intimate|Benedict/i);

  // Twelve hours later the owner is still signed in, but administration wants another code.
  await query("update auth.mfa_amr_claims set updated_at = now() - interval '13 hours' where session_id in (select id from auth.sessions where user_id = $1)", [await idOf(owner)]);
  await letTokenLapse(staff.context());
  const casePage = new URL(staff.url()).pathname;
  await staff.reload();
  await expect(staff).toHaveURL((url) => url.pathname === "/sign-in/two-step" && url.searchParams.get("next") === casePage);
  await staff.getByLabel("Six-digit code").fill(authenticatorCode(secret));
  await staff.waitForURL(`**${casePage}`);
  await expect(staff.getByText("No longer shown", { exact: true })).toBeVisible();

  // Blocking closes the conversation at once, on the other person's screen as well.
  await a.getByRole("button", { name: "Options for this conversation" }).click();
  await a.getByRole("menuitem", { name: "Block Benedict" }).click();
  await a.getByRole("alertdialog").or(a.getByRole("dialog")).getByRole("button", { name: "Block", exact: true }).click();
  await a.waitForURL(/\/messages$/);
  await expect(b.getByRole("textbox", { name: "Message Adelaide" })).toHaveCount(0);
});

test("every scheduled job runs", async ({ request }) => {
  const answer = await request.get("/api/cron/all", { headers: { authorization: `Bearer ${settings().cronSecret}` } });
  const { results } = (await answer.json()) as { results: { job: string; ok: boolean; detail: string }[] };
  expect(results.map(({ job, ok }) => ({ job, ok }))).toEqual(
    ["emergencies", "email", "memberships", "suspensions", "reminders", "retention", "figures"].map((job) => ({ job, ok: true })),
  );
});
