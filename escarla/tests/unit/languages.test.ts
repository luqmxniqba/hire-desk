import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultLocale, localeDetails, locales } from "@/i18n/config";
import { localeIn, withLocale, withoutLocale } from "@/i18n/paths";
import config from "../../next.config";

const shipped = (file: string) => readFileSync(path.join(process.cwd(), "public", file), "utf8");

describe("addresses", () => {
  it("name a language only when it is one of ours", () => {
    expect(localeIn("/es/help")).toBe("es");
    expect(localeIn("/es")).toBe("es");
    expect(localeIn("/es?code=1")).toBe("es");
    for (const path of ["/", "/help", "/estate", "/xx/help", "/ES/help", ""]) expect(localeIn(path), path).toBeNull();
  });

  it("can lose their language and get it back", () => {
    expect(withoutLocale("/es/messages/1?next=/es")).toBe("/messages/1?next=/es");
    expect(withoutLocale("/es")).toBe("/");
    expect(withoutLocale("/es?code=1")).toBe("/?code=1");
    expect(withoutLocale("/estate")).toBe("/estate");
    for (const address of ["/", "/home", "/discover?place=london", "/?code=1"]) {
      expect(withLocale(address, defaultLocale)).toBe(address);
      for (const locale of locales) expect(withoutLocale(withLocale(address, locale)), locale).toBe(address);
    }
    expect(withLocale("/", "es")).toBe("/es");
  });
});

describe("every language", () => {
  it("has a page for when there is no connection, and the service worker knows it", () => {
    const listed = /const languages = (\[.*?\]);/.exec(shipped("sw.js"))?.[1];
    expect(JSON.parse(listed ?? "[]")).toEqual([defaultLocale, ...locales.filter((locale) => locale !== defaultLocale)]);
    for (const locale of locales) expect(shipped(`offline-${locale}.html`)).toContain(`<html lang="${locale}">`);
  });

  it("says good evening later than good afternoon", () => {
    for (const { greetings } of Object.values(localeDetails)) expect(greetings.evening).toBeGreaterThan(greetings.afternoon);
  });

  it("keeps members' pages out of search engines", async () => {
    const rules = (await config.headers?.()) ?? [];
    const hidden = rules.filter(({ headers }) => headers.some(({ key, value }) => key === "X-Robots-Tag" && value.includes("noindex")));
    expect(hidden.some(({ source }) => source.startsWith(`/:locale(${locales.join("|")})/:area(`))).toBe(true);
  });
});
