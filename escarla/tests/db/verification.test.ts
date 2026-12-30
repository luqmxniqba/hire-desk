import { beforeEach, describe, expect, it } from "vitest";
import type { Locale } from "@/i18n/config";
import { asMember, asStaff, asSystem, call, sql } from "@/server/db";
import type { AccountStatus } from "@/server/db/types.generated";
import { beginVerification, recordOutcome, verificationState } from "@/server/verification";
import type { Viewer } from "@/server/viewer";
import { colleague, newMember, refusal, report, standingOf } from "../support/people";

const as = (userId: string, standing: { verified?: boolean; status?: AccountStatus } = {}) =>
  ({ userId, verified: false, status: "active", locale: "en" as Locale, ...standing }) as Viewer;
/** Starts a check and gives its identifier, which the simulated provider carries in its address. */
const begin = async (userId: string) => (await beginVerification(as(userId))).url.split("/").at(-1)!;
const rows = (userId: string) => asSystem((tx) => tx.selectFrom("verifications").selectAll().where("user_id", "=", userId).execute());
const told = async (userId: string) => ({
  notices: await asMember(userId, (tx) => tx.selectFrom("notifications").select(["kind", "data"]).execute()),
  emails: await asSystem((tx) => tx.selectFrom("email_outbox").select("template").where("user_id", "=", userId).execute()),
});

const verified = (userId: string) => asSystem((tx) => call<boolean>(tx, sql`app.is_verified(${userId}::uuid)`));
const ask = (who: string, about: string, caseId: string | null = null, why = "They look younger than they say") =>
  asStaff(who, (tx) => call(tx, sql`app.ask_for_check(${about}::uuid, ${why}, ${caseId}::uuid)`));
const statuses = async (userId: string) => (await rows(userId)).map(({ status }) => status).sort();
const events = (caseId: string) =>
  asSystem((tx) => tx.selectFrom("case_events").select(["kind", "body", "actor_id"]).where("case_id", "=", caseId).where("kind", "like", "check_%").orderBy("id").execute());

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
      "asked_by", "case_id", "decided_at", "decided_by", "expires_at", "failure_code", "id", "over_18", "photo_matched", "provider", "provider_reference_hash", "started_at", "status", "user_id",
    ]);
  });
});

describe("a check the safety team asks for", () => {
  /** A verified member whose account is limited, because a verified member reported them as under 18. */
  async function doubted() {
    const ben = await newMember({ gender: "man" });
    const caseId = await report(await newMember(), ben, { category: "underage" });
    expect(await standingOf(ben)).toBe("restricted");
    await ask(colleague.moderator, ben, caseId);
    return { ben, caseId, limited: () => beginVerification(as(ben, { status: "restricted" })) };
  }

  it("ends what was confirmed before, tells the member, and can be done while the account is limited", async () => {
    const { ben, caseId, limited } = await doubted();
    expect(await verified(ben)).toBe(false);
    expect(await verificationState(as(ben, { status: "restricted" }))).toBe("requested");
    expect((await told(ben)).notices).toContainEqual({ kind: "verification", data: { asked: true } });

    // Starting one and leaving doesn't use it up.
    await limited();
    const second = (await limited()).url.split("/").at(-1)!;
    expect(await statuses(ben)).toEqual(["requested", "started", "verified"]);
    expect(await verificationState(as(ben, { status: "restricted" }))).toBe("requested");

    await recordOutcome(second, { over18: true, photoMatched: true });
    expect(await verified(ben)).toBe(true);
    expect(await events(caseId)).toEqual([
      { kind: "check_asked", body: "They look younger than they say", actor_id: colleague.moderator },
      { kind: "check_answered", body: "Over 18, and the live picture matched the document.", actor_id: null },
    ]);
    // Passing settles the age, not the case. A person lifts the limit, by closing it.
    expect(await standingOf(ben)).toBe("restricted");
    const letters = await asSystem((tx) => tx.selectFrom("email_outbox").select("payload").where("user_id", "=", ben).where("template", "=", "verification_result").execute());
    expect(letters.map(({ payload }) => (payload as { variant: string }).variant)).toEqual(["limited"]);
  });

  it("gives them one answer, not as many tries as it takes", async () => {
    const { ben, caseId, limited } = await doubted();
    await recordOutcome((await limited()).url.split("/").at(-1)!, { over18: false, photoMatched: true });
    expect(await refusal(limited())).toBe("account_restricted");
    expect((await events(caseId)).at(-1)!.body).toBe("The document gives an age under 18.");
    // It joins the case that is already open.
    expect(await asSystem((tx) => tx.selectFrom("moderation_cases").select("id").where("subject_id", "=", ben).execute())).toEqual([{ id: caseId }]);
  });

  it("lets a person decide an unclear answer, and lets the member try again after a no", async () => {
    const { ben, caseId, limited } = await doubted();
    const check = (await limited()).url.split("/").at(-1)!;
    await recordOutcome(check, { over18: true, photoMatched: null, failureCode: "photo_unclear" });
    expect(await refusal(limited())).toBe("verification_waiting");
    expect(await refusal(ask(colleague.moderator, ben, caseId))).toBe("check_waiting");
    await asStaff(colleague.safety_lead, (tx) => call(tx, sql`app.decide_verification(${check}::uuid, false, 'Too dark to see')`));
    expect((await events(caseId)).at(-1)).toEqual({ kind: "check_answered", body: "Declined, and they can try again: Too dark to see", actor_id: colleague.safety_lead });
    await recordOutcome((await limited()).url.split("/").at(-1)!, { over18: true, photoMatched: true });
    expect(await verified(ben)).toBe(true);
    expect(await refusal(limited())).toBe("account_restricted");
  });

  it("is for those who decide checks, about somebody else who can do one", async () => {
    const ben = await newMember({ gender: "man" });
    for (const role of ["support", "finance", "analyst"] as const) expect(await refusal(ask(colleague[role], ben)), role).toBe("not_permitted");
    expect(await refusal(ask(colleague.moderator, ben, null, "Why"))).toBe("reason_required");
    expect(await refusal(ask(colleague.moderator, colleague.moderator))).toBe("not_permitted");
    expect(await refusal(ask(colleague.moderator, colleague.owner))).toBe("not_permitted");
    // A case about somebody else isn't a reason.
    expect(await refusal(ask(colleague.moderator, ben, await report(ben, ada)))).toBe("not_found");
    expect(await refusal(ask(colleague.moderator, await newMember({ onboarded: false })))).toBe("check_out_of_reach");
    expect(await verified(ben)).toBe(true);
  });

  it("doesn't show the member who asked, or that there is a case", async () => {
    const { ben } = await doubted();
    for (const column of ["asked_by", "case_id"] as const) {
      expect(await refusal(asMember(ben, (tx) => tx.selectFrom("verifications").select(column).execute())), column).toBe("no_privilege");
    }
  });
});
