import { describe, expect, it } from "vitest";
import { countFilters, readFilters } from "@/features/discovery/filters";
import { ideasFor, isPlaceIdea } from "@/features/places/ideas";

describe("filters read from an address", () => {
  it("keep what exists and drop what somebody made up", () => {
    const filters = readFilters({ from: "30", to: "17", place: "london", interest: ["jazz", "jazz", "gold"], fit: "1", speaks: ["es", "klingon"], pace: "slow" }, true);
    expect(filters).toMatchObject({ from: 30, to: null, place: "london", interests: ["jazz"], fit: true, recent: false, languages: ["es"] });
  });

  it("never accept an age under 18 or a place that isn't a name", () => {
    expect(readFilters({ from: "16", to: "120", place: "'; drop table" }, true)).toMatchObject({ from: null, to: null, place: null });
  });

  it("ignore the detailed ones for somebody whose membership lacks them", () => {
    const asked = { speaks: "es", for: "long_term", pace: "slow", interest: "jazz" };
    expect(readFilters(asked, false)).toMatchObject({ languages: [], intentions: [], pace: [], lifestyle: {}, interests: ["jazz"] });
  });

  it("are counted as the member sees them, with an age range as one", () => {
    expect(countFilters(readFilters({}, true))).toBe(0);
    expect(countFilters(readFilters({ from: "30", to: "40", interest: ["jazz", "coffee"], recent: "1" }, true))).toBe(3);
  });
});

describe("ideas for a first meeting", () => {
  it("begin with what two people share, and say why", () => {
    const [first, ...rest] = ideasFor(["jazz"]);
    expect(first).toEqual({ idea: "jazz", because: "jazz" });
    expect(rest.every((entry) => entry.because === null)).toBe(true);
    expect(ideasFor([])).toHaveLength(rest.length + 1);
  });

  it("are recognised by name, and nothing inherited counts as one", () => {
    expect(isPlaceIdea("gallery")).toBe(true);
    for (const value of ["constructor", "toString", "", null, 3]) expect(isPlaceIdea(value)).toBe(false);
  });
});
