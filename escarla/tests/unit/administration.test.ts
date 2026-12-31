import { describe, expect, it } from "vitest";
import { headlines, rates } from "@/features/admin/figures";
import { show } from "@/features/admin/measure";
import { auditDetail, signalDetail } from "@/features/admin/particulars";
import { afterWorkingDays } from "@/features/admin/queues";
import { plainSummary, type CaseFacts } from "@/server/assist/moderation";

type Monthly = Parameters<typeof rates>[0][number];
const month = (name: string, facts: Partial<Monthly>): Monthly => ({
  month: name, revenue: 0, paying: 0, joined: 0, left: 0, onboarded: 0, spend: 0, retained: null, opened: 0, closed: 0, response: null, resolution: null, onTime: null, ...facts,
});

describe("the figures", () => {
  const months = [
    month("2027-01-01", { paying: 100, revenue: 400_000, joined: 20, onboarded: 200, spend: 60_000 }),
    month("2027-02-01", { paying: 110, revenue: 440_000, joined: 25, left: 10, onboarded: 250, spend: 50_000 }),
    month("2027-03-01", { paying: 0, revenue: 0 }),
  ];

  it("measure those who left against those who were there when the month began", () => {
    expect(rates(months).churn).toEqual([null, 0.1, 0]);
  });

  it("work out revenue for each member, conversion and what finding one costs", () => {
    const { perMember, conversion, acquisition, lifetime } = rates(months);
    expect(perMember).toEqual([4000, 4000, null]);
    expect(conversion).toEqual([0.1, 0.1, null]);
    expect(acquisition).toEqual([3000, 2000, null]);
    expect(lifetime).toEqual([null, 40_000, null]);
  });

  it("say so when there is nothing to divide by, instead of showing a zero or an infinity", () => {
    const empty = headlines({ daily: [], monthly: [], range: 30, sample: false });
    for (const { value, trend } of empty) {
      expect(value === null || Number.isFinite(value)).toBe(true);
      expect((trend ?? []).every((point) => point === null || Number.isFinite(point))).toBe(true);
    }
    expect(show(null, "money")).toBe("No figure");
  });

  it("are written the same way everywhere", () => {
    expect([show(123_456, "money"), show(2_000_000, "money", true), show(0.1234, "percent"), show(0.1234, "percent", true), show(1.25, "hours"), show(1234.4, "count")]).toEqual([
      "£1,234.56", "£20k", "12.3%", "12%", "1.3 h", "1,234",
    ]);
  });
});

describe("a promise in working days", () => {
  it("skips weekends", () => {
    // A Friday, a Saturday and a Monday.
    expect(afterWorkingDays(new Date("2027-01-08T15:00:00Z"), 5).toISOString()).toBe("2027-01-15T15:00:00.000Z");
    expect(afterWorkingDays(new Date("2027-01-09T15:00:00Z"), 5).toISOString()).toBe("2027-01-15T15:00:00.000Z");
    expect(afterWorkingDays(new Date("2027-01-11T09:00:00Z"), 1).toISOString()).toBe("2027-01-12T09:00:00.000Z");
  });
});

describe("the audit log in words", () => {
  it.each([
    ["pricing.changed", { interval: "year", currency: "EUR", from: 88_200, to: 90_000 }, "Yearly, from €882 to €900"],
    ["retention.changed", { from: 1, to: 90 }, "From 1 day to 90 days"],
    ["staff.changed", { role: "analyst", active: false }, "Analyst. Access removed"],
    ["member.suspension", { category: "harassment", days: 7 }, "Harassment or threats. For 7 days"],
    ["retention.run", { dry_run: true, notifications: 1200, email_outbox: "4" }, "Preview: 1,204 would be deleted"],
    ["photo.opened", { photos: ["a", "b"] }, "2 photographs"],
    ["case.note", null, ""],
    ["case.note", ["unexpected"], ""],
  ])("%s", (action, metadata, words) => {
    expect(auditDetail(action, metadata)).toBe(words);
  });

  it("says what a check saw without repeating anybody's message", () => {
    expect(signalDetail({ likes: 20, minutes: 4 })).toBe("20 likes in 4 minutes");
    expect(signalDetail({ source: "message", message: "3d1b", rule: "gift_card", held: true })).toBe("Seen in a message. Matched: gift card. The message was held");
  });
});

describe("a case summary put together by rules", () => {
  const facts: CaseFacts = {
    category: "Harassment or threats", accountAgeDays: 0.2, evidenceKept: 1, decisions: [],
    reports: [
      { category: "Harassment or threats", source: "message", details: "", hoursAgo: 50 },
      { category: "Harassment or threats", source: "profile", details: "", hoursAgo: 2, sameReporterAs: 0 },
      { category: "Scam or fraud", source: "profile", details: "", hoursAgo: 1 },
    ],
    signals: [{ kind: "Suspicious link", score: 70 }],
  };

  it("counts people and not only reports", () => {
    expect(plainSummary(facts)).toBe(
      "3 reports from 2 members over 2 days. Reported as: harassment or threats; scam or fraud. Open alerts: suspicious link (70 of 100). " +
        "No earlier decisions about this account. The account is less than a day old. 1 sealed copy of what was reported can be opened below.",
    );
  });

  it("does not call an automatic check a report", () => {
    expect(plainSummary({ ...facts, reports: [], evidenceKept: 0, decisions: ["Warning, 3 weeks ago"] })).toMatch(/^Opened by an automatic check\. Nobody has reported this member\./);
  });
});
