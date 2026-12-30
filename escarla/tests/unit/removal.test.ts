import { describe, expect, it } from "vitest";
import { z } from "zod";
import { askedBy, checkPictured, picturedFields } from "@/features/safety/pictured";
import { spanOf } from "@/lib/span";
import { reportCategories } from "@/lib/vocabulary";

const form = z
  .object({ category: z.enum(reportCategories), ...picturedFields })
  .superRefine((input, context) => checkPictured(input.category, input, context));
const wrong = (input: Record<string, unknown>) => {
  const { error } = form.safeParse(input);
  return error ? error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`) : [];
};

describe("saying that you’re in an intimate picture", () => {
  it("is asked of nobody who reports something else", () => {
    expect(wrong({ category: "scam_or_fraud" })).toEqual([]);
    expect(askedBy("scam_or_fraud", { pictured: "self", truth: true })).toBeNull();
    expect(askedBy(null, { pictured: undefined, truth: false })).toBeNull();
  });

  it("needs an answer and, if it’s them, the declaration the law asks for", () => {
    const category = "intimate_image_abuse";
    expect(wrong({ category })).toEqual(["pictured: choose_one"]);
    expect(wrong({ category, pictured: "somebody" })).toEqual(["pictured: choose_one"]);
    expect(wrong({ category, pictured: "self" })).toEqual(["truth: accept"]);
    expect(wrong({ category, pictured: "represented", truth: null })).toEqual(["truth: accept"]);
    expect(wrong({ category, pictured: "self", truth: "on" })).toEqual([]);
    expect(wrong({ category, pictured: "no" })).toEqual([]);
    expect(askedBy(category, { pictured: "represented", truth: true })).toBe("represented");
    expect(askedBy(category, { pictured: "no", truth: true })).toBeNull();
  });
});

describe("a period of time", () => {
  it("is in years when it comes out at whole ones, whatever the leap days", () => {
    expect([365, 366, 730, 731, 1827, 2190].map(spanOf)).toEqual([1, 1, 2, 2, 5, 6].map((count) => ({ unit: "years", count })));
    expect([60, 90, 180, 400].map(spanOf)).toEqual([60, 90, 180, 400].map((count) => ({ unit: "days", count })));
  });
});
