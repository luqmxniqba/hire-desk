import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("where somebody goes after signing in", () => {
  it.each(["/messages", "/es/discover?place=london", "/members/abc?from=likes&x=1"])("goes to %s", (path) => {
    expect(safeNext(path)).toBe(path);
  });

  it.each([
    ["another site", "https://elsewhere.test/"],
    ["another site without its scheme", "//elsewhere.test"],
    ["a slash the other way", "/\\elsewhere.test"],
    ["a backslash later on", "/messages\\..\\.."],
    ["a hidden line break", "/messages\nSet-Cookie: a=b"],
    ["a script", "javascript:alert(1)"],
    ["the page they are on", "/sign-in"],
    ["the same in Spanish", "/es/sign-in/two-step"],
    ["an answer meant for a program", "/api/account/export"],
    ["nothing", undefined],
    ["a list", ["/messages"]],
  ])("never goes to %s", (_, value) => {
    expect(safeNext(value)).toBe("/home");
  });
});
