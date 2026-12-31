import { describe, expect, it } from "vitest";
import { profileTips } from "@/server/assist/profile-tips";

const keys = (locale: "en" | "es", text: string) => profileTips(locale, text).map((tip) => tip.key);
const good =
  "Saturdays start at the market and end with whatever looked best on the stove. The violin came back into the house last year, slowly and with apologies to the neighbours. What would you cook for someone who says they aren’t hungry?";

describe("suggestions about a profile, by rules", () => {
  it("leave a good one alone", () => {
    expect(keys("en", good)).toEqual(["good"]);
  });

  it("point at the worn phrase itself", () => {
    expect(profileTips("en", `I love to laugh. ${good}`)[0]).toEqual({ key: "generic", phrase: "love to laugh" });
    expect(profileTips("es", "Busco a mi media naranja.")[0]).toEqual({ key: "generic", phrase: "media naranja" });
  });

  it("notice a list of refusals, a list of I, and nothing to answer", () => {
    expect(keys("en", "No time wasters.")).toEqual(["negative", "short"]);
    const list = "I like walking by the sea in winter. I work with old maps and paper. I cook for friends on most Sundays. I read before I sleep, usually something about ships or islands.";
    expect(keys("en", list)).toEqual(["first", "question"]);
    expect(keys("es", "Abstenerse curiosos.")).toEqual(["negative", "short"]);
  });

  it("never give more than three at once", () => {
    expect(keys("en", "I love to laugh. No drama. I run. I cook. I read.").length).toBeLessThanOrEqual(3);
  });
});
