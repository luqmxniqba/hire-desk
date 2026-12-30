import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Viewer } from "@/server/viewer";

const now = new Date("2027-02-01T09:00:00Z");
let viewer: Viewer;
let demonstration = false;
vi.mock("@/server/env", () => ({ isDemo: () => demonstration }));
vi.mock("@/server/viewer", () => ({ getViewer: () => Promise.resolve(viewer), signInPath: () => Promise.resolve("/sign-in/two-step?next=%2Fadmin") }));

const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const reviewer = (session: Partial<Viewer>) =>
  ({ aal: "aal2", hasSecondFactor: true, secondStepAt: hoursAgo(1), staff: { role: "moderator", name: "Sam", permissions: ["cases.manage"] }, ...session }) as Viewer;

beforeEach(() => {
  vi.useFakeTimers({ now });
  demonstration = false;
});
afterEach(() => vi.useRealTimers());

describe("the second step for staff", () => {
  const refused = async (session: Partial<Viewer>) => {
    const { demandStaff } = await import("@/server/staff");
    viewer = reviewer(session);
    return demandStaff("cases.manage").then(() => "allowed", (error: { key: string }) => error.key);
  };
  const next = async (session: Partial<Viewer>) => (await import("@/server/staff")).secondStepPath(reviewer(session));

  it("opens administration for twelve hours, and then asks for another code", async () => {
    expect(await refused({})).toBe("allowed");
    expect(await refused({ secondStepAt: hoursAgo(11.9) })).toBe("allowed");
    expect(await refused({ secondStepAt: hoursAgo(12) })).toBe("two_step_again");
    expect(await next({ secondStepAt: hoursAgo(12) })).toBe("/sign-in/two-step?next=%2Fadmin");
  });

  it("isn’t taken on trust when the sign-in service doesn’t say when it was given", async () => {
    expect(await refused({ secondStepAt: null })).toBe("two_step_again");
  });

  it("has to be turned on first by somebody who has never used it", async () => {
    const without = { aal: "aal1", hasSecondFactor: false, secondStepAt: null } as const;
    expect(await refused(without)).toBe("two_step_required");
    expect(await next(without)).toBe("/admin/two-step");
  });

  it("is left out of the demonstration, where nobody is real", async () => {
    demonstration = true;
    expect(await refused({ aal: "aal1", hasSecondFactor: false, secondStepAt: null })).toBe("allowed");
  });

  it("gives nobody a permission their role lacks", async () => {
    viewer = reviewer({});
    const { demandStaff } = await import("@/server/staff");
    await expect(demandStaff("members.suspend")).rejects.toMatchObject({ key: "not_permitted" });
    viewer = reviewer({ staff: null });
    await expect(demandStaff()).rejects.toMatchObject({ key: "not_permitted" });
  });
});
