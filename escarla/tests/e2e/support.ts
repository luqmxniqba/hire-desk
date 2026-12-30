import { createHmac, randomInt } from "node:crypto";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { demoId } from "../../src/server/demo/ids";

/** Every fictional account signs in with this. */
export const password = "demonstration";
export const addressOf = (key: string) => `${key}@demo.escarla.example`;

type Cast = {
  /** Somebody who is not signed in, in a browser of their own. */
  visitor(): Promise<Page>;
  /** A sample member or colleague, signed in, in a browser of their own. */
  enter(key: string, path?: string): Promise<Page>;
};

/** Two photographs are taken down by one test, perhaps just as a page in another is fetching them. */
const comeAndGo = ["oliver/1", "mateo/2"].map((name) => demoId(`photo:${name}`));

/**
 * Tests ask for the people they need. Whatever those people do, the pages they see must not log an
 * error, which also catches anything the content security policy has refused.
 */
export const test = base.extend<{ cast: Cast; tolerated: RegExp[] }>({
  tolerated: [[], { option: true }],
  cast: async ({ browser, tolerated }, use) => {
    const contexts: BrowserContext[] = [];
    const problems: string[] = [];
    const visitor = async () => {
      // Limits count by address. In production the platform sets this header, whatever a visitor sends.
      const context = await browser.newContext({ extraHTTPHeaders: { "x-real-ip": `198.51.${randomInt(256)}.${randomInt(256)}` } });
      contexts.push(context);
      const page = await context.newPage();
      const note = (text: string) => {
        if (/404 \(Not Found\)/.test(text) && comeAndGo.some((id) => text.includes(`/photo/${id}`))) return;
        if (!tolerated.some((pattern) => pattern.test(text))) problems.push(`${new URL(page.url()).pathname}: ${text.slice(0, 400)}`);
      };
      page.on("pageerror", (error) => note(String(error)));
      page.on("console", (message) => (message.type() === "error" ? note(`${message.text()} ${message.location().url}`) : undefined));
      return page;
    };
    await use({
      visitor,
      enter: async (key, path = "/home") => {
        const page = await visitor();
        await signIn(page, addressOf(key), password, path);
        return page;
      },
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(problems).toEqual([]);
  },
});

export { expect };

export async function signIn(page: Page, email: string, secret: string, path = "/home") {
  await page.goto(`/sign-in?next=${encodeURIComponent(path)}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
}

/** Does something that asks the server for a change, and waits for the answer. */
export async function answered(page: Page, act: () => Promise<unknown>) {
  await Promise.all([page.waitForResponse((response) => response.request().method() === "POST"), act()]);
}

/** A small picture nobody has uploaded before: plain noise, drawn in the page. */
export async function picture(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const data = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 900, height: 1125 });
    const context = canvas.getContext("2d")!;
    for (let y = 0; y < 15; y += 1) {
      for (let x = 0; x < 12; x += 1) {
        context.fillStyle = `hsl(${Math.random() * 360} 40% ${20 + Math.random() * 60}%)`;
        context.fillRect(x * 75, y * 75, 75, 75);
      }
    }
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1]!;
  });
  return { name: "picture.jpg", mimeType: "image/jpeg", buffer: Buffer.from(data, "base64") };
}

/** What an authenticator app would show, `ahead` half-minutes from now. */
export function authenticatorCode(secret: string, ahead = 0): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((letter) => letters.indexOf(letter).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + ahead));
  const digest = createHmac("sha1", key).update(counter).digest();
  const at = digest[19]! & 15;
  return String((digest.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The rest of setting up two-step sign-in, from the dialog that is showing the key to scan. */
export async function finishSetUp(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Scan this with an authenticator app" })).toBeVisible();
  const secret = (await dialog.locator("p.font-mono").textContent())!.replace(/\s/g, "");
  await dialog.getByLabel("Code from the app").fill(authenticatorCode(secret));
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(dialog.getByRole("heading", { name: "Your recovery codes" })).toBeVisible();
  const recovery = await dialog.getByRole("listitem").allTextContents();
  await dialog.getByRole("button", { name: "I’ve saved them" }).click();
  return { secret, recovery };
}
