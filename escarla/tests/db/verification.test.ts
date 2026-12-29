import { beforeEach, describe, expect, it } from "vitest";
import type { Locale } from "@/i18n/config";
import { asMember, asSystem, call, sql } from "@/server/db";
import type { AccountStatus } from "@/server/db/types.generated";
import { beginVerification, recordOutcome, verificationState } from "@/server/verification";
import type { Viewer } from "@/server/viewer";
import { newMember, refusal, standingOf } from "../support/people";

const as = (userId: string, standing: { verified?: boolean; status?: AccountStatus } = {}) =>
  ({ userId, verified: false, status: "active", locale: "en" as Locale, ...standing }) as Viewer;
/** Starts a check and gives its identifier, which the simulated provider carries in its address. */
const begin = async (userId: string) => (await beginVerification(as(userId))).url.split("/").at(-1)!;
const rows = (userId: string) => asSystem((tx) => tx.selectFrom("verifications").selectAll().where("user_id", "=", userId).execute());
const told = async (userId: string) => ({
  notices: await asMember(userId, (tx) => tx.selectFrom("notifications").select(["kind", "data"]).execute()),
  emails: await asSystem((tx) => tx.selectFrom("email_outbox").select("template").where("user_id", "=", userId).execute()),
});

let ada: string;
beforeEach(async () => {
  ada = await newMember({ verified: false });
});

describe("an identity check", () => {
  it("that finds everything in order confirms the member for two years, and tells them", async () => {
    await recordOutcome(await begin(ada), { over18: true, photoMatched: true });
    expect(await asSystem((tx) => call<boolean>(tx, sql`app.is_verified(${ada}::uuid)`))).toBe(true);
    const [check] = await rows(ada);
    expect(check).toMatchObject({ status: "verified", over_18: true, photo_matched: true, failure_code: null });
    const days = (new Date(check!.expires_at!).getTime() - Date.now()) / 864e5;
    expect(Math.round(days)).toBe(730);
    expect(await told(ada)).toEqual({ notices: [{ kind: "verification", data: { approved: true } }], emails: [{ template: "verification_result" }] });
    expect(await refusal(beginVerification(as(ada, { verified: true })))).toBe("already_verified");
  });

  it("that isn't clear waits for a person, and can't be started again meanwhile", async () => {
    await recordOutcome(await begin(ada), { over18: true, photoMatched: null, failureCode: "poor_image" });
    expect(await verificationState(as(ada))).toBe("needs_review");
    expect(await told(ada)).toEqual({ notices: [], emails: [] });
    expect(await refusal(beginVerification(as(ada)))).toBe("verification_waiting");
  });

  it("that finds somebody under 18 holds the account at once, opens an emergency case and offers no second try", async () => {
    await recordOutcome(await begin(ada), { over18: false, photoMatched: true });
    expect(await standingOf(ada)).toBe("restricted");
    const cases = await asSystem((tx) => tx.selectFrom("moderation_cases").select(["category", "priority", "status"]).where("subject_id", "=", ada).execute());
    expect(cases).toEqual([{ category: "underage", priority: "emergency", status: "open" }]);
    const signals = await asSystem((tx) => tx.selectFrom("risk_signals").select(["kind", "score"]).where("user_id", "=", ada).execute());
    expect(signals).toEqual([{ kind: "possible_minor", score: 100 }]);
    expect(await told(ada)).toEqual({ notices: [], emails: [] });
    expect(await refusal(beginVerification(as(ada, { status: "restricted" })))).toBe("account_restricted");
  });

  it("counts only the first answer, however often the provider repeats itself", async () => {
    const id = await begin(ada);
    await recordOutcome(id, { over18: true, photoMatched: null });
    await recordOutcome(id, { over18: true, photoMatched: true });
    expect((await rows(ada)).map((row) => row.status)).toEqual(["needs_review"]);
  });

  it("replaces one that was started and abandoned", async () => {
    const first = await begin(ada);
    const second = await begin(ada);
    expect((await rows(ada)).map((row) => row.id)).toEqual([second]);
    await recordOutcome(first, { over18: true, photoMatched: true });
    expect((await rows(ada)).map((row) => row.status)).toEqual(["started"]);
  });

  it("leaves nothing behind but the answer", async () => {
    await recordOutcome(await begin(ada), { over18: true, photoMatched: true });
    const [check] = await rows(ada);
    expect(Object.keys(check!).sort()).toEqual([
      "decided_at", "decided_by", "expires_at", "failure_code", "id", "over_18", "photo_matched", "provider", "provider_reference_hash", "started_at", "status", "user_id",
    ]);
  });
});
