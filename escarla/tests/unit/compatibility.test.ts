import { describe, expect, it } from "vitest";
import { arrange, compatibility, type CompatibilityProfile } from "@/lib/compatibility";

const person = (overrides: Partial<CompatibilityProfile> = {}): CompatibilityProfile => ({
  intentions: ["lasting_partnership"],
  interests: ["architecture", "cooking", "jazz"],
  languages: ["en"],
  pace: "unhurried",
  lifestyle: { rhythm: "early", travel: "often", smokes: "no" },
  areaId: "london",
  ...overrides,
});

describe("compatibility", () => {
  it("is the same from either side", () => {
    const other = person({ interests: ["jazz", "sailing"], pace: "steady", areaId: "bath" });
    expect(compatibility(person(), other).score).toBeCloseTo(compatibility(other, person()).score, 10);
  });

  it("calls a close fit strong and names the reasons", () => {
    const result = compatibility(person(), person({ interests: ["architecture", "jazz", "wine"] }));
    expect(result.level).toBe("strong");
    expect(result.reasons).toContainEqual({ kind: "interests", values: ["architecture", "jazz"] });
    expect(result.reasons).toContainEqual({ kind: "intentions", values: ["lasting_partnership"] });
    expect(result.reasons).toContainEqual({ kind: "place", values: ["london"] });
  });

  it("does not pretend when there is little in common", () => {
    const result = compatibility(
      person(),
      person({
        intentions: ["open_to_see"],
        interests: ["skiing"],
        languages: ["es"],
        pace: "spontaneous",
        lifestyle: { rhythm: "late", smokes: "yes" },
        areaId: "madrid",
      }),
    );
    expect(result.level).toBe("open");
    expect(result.reasons).toEqual([]);
  });

  it("ranks neighbouring intentions between a match and a mismatch", () => {
    const score = (intentions: string[]) => compatibility(person(), person({ intentions })).score;
    expect(score(["lasting_partnership"])).toBeGreaterThan(score(["companionship"]));
    expect(score(["companionship"])).toBeGreaterThan(score(["open_to_see"]));
  });

  it("does not punish someone for hiding a field", () => {
    const hidden = compatibility(person(), person({ intentions: [] })).score;
    const mismatched = compatibility(person(), person({ intentions: ["open_to_see"] })).score;
    expect(hidden).toBeGreaterThan(mismatched);
  });

  it("stays within bounds", () => {
    const everything = person({ interests: Array.from({ length: 12 }, (_, i) => `x${i}`), languages: ["en", "es"] });
    const { score } = compatibility(everything, everything);
    expect(score).toBeGreaterThan(0.9);
    expect(score).toBeLessThanOrEqual(1);
  });
});

describe("arrange", () => {
  const people = Array.from({ length: 12 }, (_, i) => ({ id: i, score: (12 - i) / 12, joinedAt: new Date(2026, 0, i + 1) }));
  it("leaves the order alone when personalisation is off", () => {
    expect(arrange(people, false)).toEqual(people);
  });
  it("leads with fit, keeps every fifth place for newcomers and loses nobody", () => {
    const order = arrange(people, true).map((p) => p.id);
    expect(order.slice(0, 4)).toEqual([0, 1, 2, 3]);
    expect(order[4]).toBe(11);
    expect(new Set(order).size).toBe(12);
  });
});
