import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./support";

/**
 * Every page, in both languages and at both sizes: it has one main heading and a title, nothing
 * hangs over the side, and an automatic check finds nothing against WCAG 2.2 A or AA.
 */
const standards = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function faults(page: Page): Promise<string[]> {
  const found: string[] = [];
  const facts = await page.evaluate(() => {
    const edge = document.documentElement.clientWidth;
    const inside = (element: Element) => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (/auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowX)) return true;
      }
      return false;
    };
    return {
      title: document.title,
      headings: [...document.querySelectorAll("h1")].filter((heading) => heading.getClientRects().length > 0).length,
      over: document.documentElement.scrollWidth - edge,
      widest: [...document.body.querySelectorAll("*")]
        .filter((element) => element.getBoundingClientRect().right > edge + 1 && !inside(element))
        .slice(0, 2)
        .map((element) => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 60)}`),
    };
  });
  if (!facts.title) found.push("no title");
  if (facts.headings !== 1) found.push(`${facts.headings} main headings`);
  if (facts.over > 0) found.push(`${facts.over}px too wide: ${facts.widest.join(", ")}`);
  const { violations } = await new AxeBuilder({ page }).withTags(standards).analyze();
  for (const { id, nodes } of violations) found.push(`${id}: ${nodes.slice(0, 3).map((node) => `${node.target.join(" ")} (${node.any[0]?.message ?? node.failureSummary})`).join(" | ")}`);
  return found;
}

/** Visits each page in turn and reports everything at once, instead of stopping at the first. */
async function sweep(page: Page, paths: string[]) {
  const all: Record<string, string[]> = {};
  for (const path of paths) {
    await page.goto(path);
    // A page that arrives in pieces keeps the later ones out of sight until they are complete.
    await expect(page.locator("h1:visible")).toHaveCount(1);
    const found = await faults(page);
    if (found.length > 0) all[path] = found;
  }
  expect(all).toEqual({});
}
const spanish = (paths: string[]) => paths.map((path) => (path === "/" ? "/es" : `/es${path}`));

const publicPages = [
  "/", "/membership", "/safety", "/help", "/help/how-escarla-works", "/help/memberships-compared", "/contact", "/legal/terms", "/legal/privacy",
  "/legal/community", "/legal/cookies", "/legal/subscriptions", "/legal/reporting", "/join", "/sign-in", "/forgot",
];
const conversation = "/messages/1b05a117-ac97-502c-8b0c-f0158a63ebb6";
const memberPages = {
  meeting: ["/home", "/discover", "/discover?view=one", "/connections", "/connections?view=sent", "/connections?view=saved", "/members/mdtdptf4v3dr", "/messages", conversation, "/notifications", "/places"],
  profile: ["/profile", ...["photographs", "words", "about", "identity", "intentions", "place", "interests", "tone", "visibility"].map((section) => `/profile/edit/${section}`)],
  settings: ["/settings", "/settings/privacy", "/settings/notifications", "/settings/security", "/settings/membership", "/settings/membership/cancel", "/settings/data", "/settings/account", "/support", "/account/status"],
};
const adminPages = {
  safety: ["", "/figures", "/cases", "/cases/4d18c4b8-49df-599b-866e-ba740082101e", "/cases/7e977d0a-0b4f-54ee-8076-2a02bb790d53", "/messages", "/photographs", "/identity", "/alerts", "/appeals"],
  running: ["/members", "/members/f3835d66-34ba-5c8a-8319-f2afcdb57ed9", "/support", "/support/1566ce46-99e3-58bf-8424-2f73eadc6a89", "/memberships", "/refunds", "/prices", "/staff", "/audit", "/retention", "/system"],
};

test.describe("nothing is out of place", () => {
  test.describe.configure({ timeout: 120_000 });

  test("on the public pages", async ({ cast }) => sweep(await cast.visitor(), publicPages));
  test("on the public pages in Spanish", async ({ cast }) => sweep(await cast.visitor(), spanish(publicPages)));
  test("on the demonstration’s own pages", async ({ cast }) => sweep(await cast.visitor(), ["/demo", "/demo/mailbox"]));

  for (const [part, paths] of Object.entries(memberPages)) {
    test(`on a member’s pages: ${part}`, async ({ cast }) => sweep(await cast.enter("clara"), paths));
    test(`on a member’s pages in Spanish: ${part}`, async ({ cast }) => sweep(await cast.enter("clara"), spanish(paths)));
  }
  for (const [part, paths] of Object.entries(adminPages)) {
    test(`in the administration area: ${part}`, async ({ cast }) => sweep(await cast.enter("staff-owner", "/admin"), paths.map((path) => `/admin${path}`)));
  }

  test("on pages for somebody whose account is closed to them", async ({ cast }) => {
    const page = await cast.enter("vivienne");
    await sweep(page, ["/account/status", "/account/support", "/es/account/status"]);
  });

  test("in dialogs and menus", async ({ cast }, info) => {
    const page = await cast.enter("james");
    const phone = info.project.name === "phone";
    const all: Record<string, string[]> = {};
    const look = async (name: string, path: string, open: () => Promise<unknown>, settled: () => Promise<unknown>) => {
      await page.goto(path);
      await open();
      await settled();
      const found = (await faults(page)).filter((fault) => !fault.endsWith("main headings"));
      if (found.length > 0) all[name] = found;
    };
    const dialog = () => expect(page.getByRole("dialog")).toBeVisible();
    await look("filters", "/discover", () => page.getByRole("button", { name: "Filter" }).click(), dialog);
    await look("report", "/members/mdtdptf4v3dr", () => page.getByRole("button", { name: /^Report / }).click(), dialog);
    await look("deletion", "/settings/account", () => page.getByRole("button", { name: "Delete my account" }).click(), dialog);
    await look("two-step sign-in", "/settings/security", () => page.getByRole("button", { name: "Set up two-step sign-in" }).click(), dialog);
    if (!phone) await look("menu", "/home", () => page.getByRole("button", { name: "You", exact: true }).click(), () => expect(page.getByRole("menu")).toBeVisible());
    // While a menu is open the rest of the page is hidden from screen readers. The checker accepts that
    // for a dialog and not for a menu, so what matters is tested instead: focus can't leave the menu.
    if (all.menu) {
      expect(all.menu).toEqual([expect.stringMatching(/^aria-hidden-focus: /)]);
      for (const key of ["Tab", "Shift+Tab", "Tab"]) {
        await page.keyboard.press(key);
        expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[role=menu]")))).toBe(true);
      }
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "You", exact: true })).toBeFocused();
      delete all.menu;
    }
    expect(all).toEqual({});
  });
});

/** Goes through a page with the Tab key and names whatever had focus while something else covered it, or it was off the screen. */
async function hiddenStops(page: Page, path: string): Promise<{ stops: number; hidden: string[] }> {
  await page.goto(path);
  const hidden: string[] = [];
  let stops = 0;
  for (; stops < 200; stops += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(async () => {
      // The link to the content appears when it gets focus, and goes again when it loses it.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await Promise.all(document.getAnimations().filter((one) => one instanceof CSSTransition).map((one) => one.finished.catch(() => undefined)));
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      // Ticks and switches are drawn by their label. The real control is there, but too small to see.
      const own = element.getBoundingClientRect();
      const label = element.closest("label");
      const box = own.width < 3 || own.height < 3 || getComputedStyle(element).opacity === "0" ? (label ?? element).getBoundingClientRect() : own;
      const x = Math.min(innerWidth - 2, Math.max(1, box.x + box.width / 2));
      const top = document.elementFromPoint(x, box.y + box.height / 2);
      const seen = top !== null && (element.contains(top) || top.contains(element) || Boolean(label?.contains(top)));
      return { seen, name: `${element.tagName.toLowerCase()} ${(element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 40)}` };
    });
    if (!at) break;
    if (!at.seen) hidden.push(at.name);
  }
  return { stops, hidden };
}

test("whatever the keyboard reaches is never hidden behind a bar", async ({ cast }) => {
  test.setTimeout(90_000);
  const visitor = await cast.visitor();
  const member = await cast.enter("james");
  const [outside, inside] = await Promise.all([
    (async () => [await hiddenStops(visitor, "/"), await hiddenStops(visitor, "/join")])(),
    (async () => [await hiddenStops(member, "/home"), await hiddenStops(member, "/discover"), await hiddenStops(member, "/settings/account")])(),
  ]);
  for (const { stops, hidden } of [...outside, ...inside]) {
    expect(hidden).toEqual([]);
    expect(stops).toBeGreaterThan(5);
  }
});

test("a page opens at its top, and going back returns to where somebody was", async ({ cast, isMobile }) => {
  const page = await cast.enter("clara", "/discover");
  const top = () => page.evaluate(() => Math.round(window.scrollY));
  const follow = async (href: string) => {
    const link = page.locator(`main a[href^="${href}"]:not([aria-hidden])`).last();
    await link.scrollIntoViewIfNeeded();
    const left = await top();
    expect(left).toBeGreaterThan(300);
    await link.click();
    await page.waitForURL((url) => url.pathname.startsWith(href));
    // The page itself, not what stands in for it.
    await expect(page.locator("main .skeleton")).toHaveCount(0);
    await expect(page.locator("main h1")).toBeVisible();
    expect(await top()).toBe(0);
    await page.goBack();
    await expect.poll(async () => Math.abs((await top()) - left)).toBeLessThan(120);
  };
  await follow("/members/");
  if (isMobile) {
    // Here a short placeholder follows a long page, which used to leave people in the middle of the next one.
    await page.goto("/profile");
    await follow("/support");
  }
});
