import { describe, expect, it } from "vitest";
import { typeset } from "@/lib/typography";

describe("typeset", () => {
  it("curls apostrophes and quotation marks", () => {
    expect(typeset("I'm told it's good")).toBe("I’m told it’s good");
    expect(typeset('She said "yes" twice')).toBe("She said “yes” twice");
    expect(typeset("the 'slow' train, the readers' room")).toBe("the ‘slow’ train, the readers’ room");
  });
  it("leaves everything else alone", () => {
    expect(typeset("¿Qué tal? «Bien»")).toBe("¿Qué tal? «Bien»");
  });
});
