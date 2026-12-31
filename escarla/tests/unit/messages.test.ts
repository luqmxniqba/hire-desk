import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { locales } from "@/i18n/config";

/** The interface text is content we ship, so it is tested like code. */
const folder = path.join(process.cwd(), "messages");
const files = readdirSync(path.join(folder, "en"));

function flatten(value: unknown, prefix = ""): Map<string, string> {
  const result = new Map<string, string>();
  if (typeof value === "string") return result.set(prefix, value);
  for (const [key, child] of Object.entries(value as object)) {
    for (const [name, text] of flatten(child, prefix ? `${prefix}.${key}` : key)) result.set(name, text);
  }
  return result;
}
const load = (locale: string, file: string) => flatten(JSON.parse(readFileSync(path.join(folder, locale, file), "utf8")));
/** The names of the values a message expects. Words inside a plural or select branch don't count. */
const placeholders = (text: string) => {
  const names = new Set<string>();
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "}") depth -= 1;
    if (text[index] !== "{") continue;
    if (depth === 0) names.add(/^\{\s*(\w+)/.exec(text.slice(index))?.[1] ?? "?");
    depth += 1;
  }
  return [...names].sort().join(",");
};
const tags = (text: string) => [...new Set([...text.matchAll(/<(\w+)>/g)].map((match) => match[1]))].sort().join(",");

describe("interface text", () => {
  for (const locale of locales) {
    it(`has the same files in ${locale}`, () => {
      expect(readdirSync(path.join(folder, locale)).sort()).toEqual([...files].sort());
    });
  }

  for (const file of files) {
    const english = load("en", file);
    for (const locale of locales) {
      const texts = load(locale, file);
      if (locale !== "en") {
        it(`${locale}/${file} has every message, with the same values`, () => {
          expect([...texts.keys()].sort()).toEqual([...english.keys()].sort());
          for (const [key, text] of english) {
            expect(placeholders(texts.get(key)!), key).toBe(placeholders(text));
            expect(tags(texts.get(key)!), key).toBe(tags(text));
          }
        });
      }
      it(`${locale}/${file} is typeset`, () => {
        for (const [key, text] of texts) {
          expect(text, key).not.toMatch(/['"]/);
          expect(text.trim(), `${key} is empty`).not.toBe("");
          expect(text, `${key} has stray spaces`).toBe(text.trim());
        }
      });
    }
  }
});
