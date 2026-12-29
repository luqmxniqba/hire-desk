import { describe, expect, it } from "vitest";
import { billingClock } from "@/server/billing/clock";

const at = (text: string) => new Date(`${text}T10:00:00Z`);
const day = (date: Date) => date.toISOString().slice(0, 10);

describe("when a membership renews", () => {
  it("keeps the day of the month it began on, however short the months between", () => {
    const start = at("2027-01-31");
    const days = [1, 2, 3, 4, 13].map((count) => day(billingClock.advance(start, "month", count)));
    expect(days).toEqual(["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2028-02-29"]);
  });

  it("follows one period with the next without losing the day", () => {
    const start = at("2027-01-31");
    let end = billingClock.advance(start, "month", 1);
    const days = Array.from({ length: 4 }, () => day((end = billingClock.following(start, end, "month"))));
    expect(days).toEqual(["2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30"]);
  });

  it("survives a leap day and a change from monthly to yearly", () => {
    expect(day(billingClock.advance(at("2028-02-29"), "year", 1))).toBe("2029-02-28");
    expect(day(billingClock.advance(at("2028-02-29"), "year", 4))).toBe("2032-02-29");
    expect(day(billingClock.following(at("2027-01-31"), at("2027-04-30"), "year"))).toBe("2028-04-30");
  });
});

describe("the days somebody has to change their mind", () => {
  it("never end early", () => {
    expect(billingClock.coolingOffEnd(at("2027-03-01"), 14).toISOString()).toBe("2027-03-15T23:59:59.000Z");
    expect(billingClock.coolingOffEnd(new Date("2027-03-01T23:59:00Z"), 14).toISOString()).toBe("2027-03-15T23:59:59.000Z");
  });

  it("are charged for by whole days, starting with the first", () => {
    const start = at("2027-03-01");
    expect(billingClock.daysUsed(start, start)).toBe(1);
    expect(billingClock.daysUsed(start, new Date("2027-03-02T09:00:00Z"))).toBe(1);
    expect(billingClock.daysUsed(start, new Date("2027-03-02T11:00:00Z"))).toBe(2);
    expect(billingClock.daysIn(start, at("2027-04-01"))).toBe(31);
  });
});

describe("the reminder before somebody pays again", () => {
  it("comes three weeks before each yearly renewal", () => {
    const next = (after: string) => day(billingClock.nextReminder({ interval: "year", startedAt: at("2027-03-10"), periodEnd: at("2028-03-10"), after: at(after) }));
    expect(next("2027-03-10")).toBe("2028-02-18");
    // Once it has been sent, the next one belongs to the year after.
    expect(next("2028-02-19")).toBe("2029-02-17");
  });

  it("comes at least once in every six months for somebody who pays monthly", () => {
    const startedAt = at("2027-01-15");
    let after = startedAt;
    let last = startedAt;
    for (let sent = 0; sent < 6; sent += 1) {
      const due = billingClock.nextReminder({ interval: "month", startedAt, periodEnd: at("2027-02-15"), after });
      expect((due.getTime() - last.getTime()) / 86_400_000).toBeLessThanOrEqual(184);
      expect(due.getTime()).toBeGreaterThan(after.getTime());
      after = last = due;
    }
  });

  it("also comes before an introductory price ends", () => {
    const facts = { interval: "month", startedAt: at("2027-01-15"), periodEnd: at("2027-02-15"), fullPriceFrom: at("2027-04-15") } as const;
    expect(day(billingClock.nextReminder({ ...facts, after: at("2027-01-15") }))).toBe("2027-04-08");
    expect(day(billingClock.nextReminder({ ...facts, after: at("2027-04-09") }))).toBe("2027-07-08");
  });
});
