import { beforeEach, describe, expect, it } from "vitest";
import { asMember, asStaff, asSystem, call, database, rowsOf, sql } from "@/server/db";
import { seal, unseal } from "@/server/crypto";
import { env } from "@/server/env";
import { alertAboutReport, alertTeam, remindTeam } from "@/server/safety/alert";
import { openCase } from "@/server/safety/cases";
import { colleague, connect, decide, givePlan, newColleague, newMember, newPhotograph, refusal, report, sample, standingOf, write } from "../support/people";

const asked = <T>(who: string, expression: ReturnType<typeof sql>) => asStaff(who, (tx) => call<T>(tx, expression));
const step = (who: string, caseId: string, action: string, note = "") => asked(who, sql`app.update_case(${caseId}::uuid, ${action}, ${note})`);
const theCase = (id: string) => asSystem((tx) => tx.selectFrom("moderation_cases").selectAll().where("id", "=", id).executeTakeFirstOrThrow());
const audited = (action: string, target: string) =>
  asSystem((tx) => tx.selectFrom("audit_log").select(["actor_id", "reason", "metadata"]).where("action", "=", action).where("target_id", "=", target).orderBy("id", "desc").execute());
const settle = (id: string, change: { paused_at?: Date | null; deletion_due_at?: Date | null }) =>
  asSystem(async (tx) => {
    await tx.updateTable("accounts").set(change).where("id", "=", id).execute();
    await call(tx, sql`app.settle_account(${id}::uuid)`);
  });

let ada: string;
let ben: string;
beforeEach(async () => {
  ada = await newMember({ name: "Ada", gender: "woman" });
  ben = await newMember({ name: "Ben", gender: "man" });
});

describe("reporting", () => {
  it("opens a case with a deadline that fits how serious it is", async () => {
    const minutes = async (category: string) => {
      const item = await theCase(await report(ada, await newMember({ gender: "man" }), { category }));
      return { priority: item.priority, hours: Math.round((new Date(item.due_at).getTime() - new Date(item.opened_at).getTime()) / 36e5) };
    };
    // In the groups, and with the hours, that the public reporting page promises.
    for (const category of ["immediate_danger", "underage", "coercion_or_trafficking"]) expect(await minutes(category), category).toEqual({ priority: "emergency", hours: 1 });
    for (const category of ["intimate_image_abuse", "soliciting_payment", "scam_or_fraud", "unwanted_images", "harassment", "hate"]) {
      expect(await minutes(category), category).toEqual({ priority: "urgent", hours: 12 });
    }
    for (const category of ["impersonation", "stolen_photographs", "other"]) expect(await minutes(category), category).toEqual({ priority: "routine", hours: 48 });
  });

  it("gathers reports about one person in one case, at the priority of the gravest", async () => {
    const eve = await newMember();
    const first = await report(ada, ben, { category: "harassment" });
    const second = await report(eve, ben, { category: "coercion_or_trafficking" });
    expect(second).toBe(first);
    expect(await theCase(first)).toMatchObject({ priority: "emergency", category: "coercion_or_trafficking" });
    // A later, lesser report does not lower it again.
    await report(await newMember(), ben, { category: "other" });
    expect((await theCase(first)).priority).toBe("emergency");
  });

  it("is free to everybody, whatever their plan, and still possible after a connection has ended", async () => {
    const conversation = await connect(ada, ben);
    const { message_id } = await write(ben, conversation, "Something unpleasant");
    await asMember(ben, (tx) => call(tx, sql`app.end_match(${ada}::uuid)`));
    const caseId = await report(ada, ben, { source: "message", message: message_id, evidence: seal("sealed", "evidence", "report") });
    expect((await theCase(caseId)).status).toBe("open");
    // They can still be found by name to be reported.
    const past = await asMember(ada, (tx) => rowsOf<{ display_name: string }>(tx, sql`app.my_past_connections()`));
    expect(past.map((row) => row.display_name)).toEqual(["Ben"]);
  });

  it("accepts as evidence only what the other person really sent, or really showed", async () => {
    const conversation = await connect(ada, ben);
    const mine = await write(ada, conversation, "Written by me");
    expect(await refusal(report(ada, ben, { source: "message", message: mine.message_id }))).toBe("not_found");
    const theirs = await write(ben, conversation, "Written by them");
    expect(await refusal(report(await newMember(), ben, { source: "message", message: theirs.message_id }))).toBe("not_found");
    expect(await refusal(report(ada, ben, { source: "photo", photo: await newPhotograph(ada) }))).toBe("not_found");
  });

  it("can block in the same step", async () => {
    const conversation = await connect(ada, ben);
    await report(ada, ben, { block: true });
    expect(await refusal(write(ben, conversation))).toBe("conversation_closed");
  });

  it("tells the reporter it was read, and never what was decided", async () => {
    const caseId = await report(ada, ben);
    await step(colleague.moderator, caseId, "close", "Spoke to both. Nothing further.");
    const mine = await asMember(ada, (tx) => rowsOf<Record<string, unknown>>(tx, sql`app.my_reports()`));
    expect(mine).toMatchObject([{ closed: true, category: "harassment" }]);
    expect(JSON.stringify(mine)).not.toContain("Spoke to both");
    const notice = await asMember(ada, (tx) => tx.selectFrom("notifications").select("data").where("kind", "=", "safety").executeTakeFirstOrThrow());
    expect(notice.data).toEqual({ outcome: "reviewed" });
    // The person reported is not told that anybody reported them.
    expect(await asMember(ben, (tx) => tx.selectFrom("notifications").select("kind").execute())).toEqual([]);
  });
});

describe("the precaution after an emergency report", () => {
  const introducedTo = (viewer: string) => asMember(viewer, (tx) => rowsOf<{ user_id: string }>(tx, sql`app.discovery_candidates(500)`));
  const noticesOf = (id: string) => asMember(id, (tx) => tx.selectFrom("notifications").select(["kind", "subject_id", "data"]).execute());

  it("takes somebody out of discovery, both ways, until a person has looked", async () => {
    expect((await introducedTo(ada)).map((row) => row.user_id)).toContain(ben);
    expect((await introducedTo(ben)).length).toBeGreaterThan(0);
    const caseId = await report(ada, ben, { category: "underage" });
    expect(await standingOf(ben)).toBe("restricted");
    expect((await introducedTo(ada)).map((row) => row.user_id)).not.toContain(ben);
    expect(await introducedTo(ben)).toEqual([]);
    // Nothing tells them why, or that anybody reported them.
    expect(await noticesOf(ben)).toEqual([]);
    expect(await step(colleague.moderator, caseId, "note", "Asked the specialist for a second reading.")).toBeNull();
    // Whoever closes the case is told whose account opened again, so that the member hears about it.
    // Only somebody senior can say that an emergency is over.
    expect(await refusal(step(colleague.moderator, caseId, "close", "Looks fine to me."))).toBe("case_needs_safety_lead");
    expect(await step(colleague.safety_lead, caseId, "close", "Identity check confirms their age.")).toBe(ben);
    expect(await standingOf(ben)).toBe("active");
    expect((await introducedTo(ben)).length).toBeGreaterThan(0);
    expect(await noticesOf(ben)).toEqual([{ kind: "safety", subject_id: null, data: { hold: "ended" } }]);
  });

  it("says nothing about reopening when a case closes and nothing had been held", async () => {
    const caseId = await report(ada, ben);
    expect(await step(colleague.moderator, caseId, "close", "Spoke to both. Nothing further.")).toBeNull();
    expect(await noticesOf(ben)).toEqual([]);
  });

  it("cannot be set off by somebody unknown to them who has not been checked either", async () => {
    const stranger = await newMember({ verified: false });
    const caseId = await report(stranger, ben, { category: "underage" });
    expect((await theCase(caseId)).priority).toBe("emergency");
    expect(await standingOf(ben)).toBe("active");
  });

  it("outlasts pausing, and asking to leave and then staying", async () => {
    await report(ada, ben, { category: "immediate_danger" });
    await settle(ben, { deletion_due_at: new Date(Date.now() + 30 * 864e5) });
    expect(await standingOf(ben)).toBe("deletion_scheduled");
    await settle(ben, { deletion_due_at: null });
    expect(await standingOf(ben)).toBe("restricted");
    await settle(ben, { paused_at: new Date() });
    expect(await standingOf(ben)).toBe("paused");
    await settle(ben, { paused_at: null });
    expect(await standingOf(ben)).toBe("restricted");
  });

  it("stays while another emergency about the same person is open, or a person has limited them", async () => {
    const caseId = await report(ada, ben, { category: "underage" });
    await decide(ben, { kind: "restriction", caseId });
    await step(colleague.safety_lead, caseId, "close", "Dealt with by a restriction.");
    expect(await standingOf(ben)).toBe("restricted");
  });
});

describe("evidence", () => {
  it("opens only for the roles that need it, only with a reason, and every time is recorded", async () => {
    const sealed = seal("the message", "evidence", "report");
    await report(ada, ben, { evidence: sealed });
    const { id } = await asSystem((tx) => tx.selectFrom("reports").select("id").where("reporter_id", "=", ada).executeTakeFirstOrThrow());
    const open = (who: string, why: string) => asStaff(who, (tx) => rowsOf<{ sealed: string }>(tx, sql`app.read_evidence(${id}::uuid, ${why})`));
    expect(await refusal(open(colleague.moderator, " why "))).toBe("reason_required");
    for (const role of ["support", "finance", "analyst"] as const) expect(await refusal(open(colleague[role], "Curious about this one"))).toBe("not_permitted");
    expect(await audited("evidence.opened", id)).toEqual([]);
    const [row] = await open(colleague.moderator, "Reading the reported message");
    expect(unseal(row!.sealed, "evidence", "report")).toBe("the message");
    expect(await audited("evidence.opened", id)).toMatchObject([{ actor_id: colleague.moderator, reason: "Reading the reported message" }]);
  });

  it("survives its owner removing the photograph, until the case is finished", async () => {
    const photo = await newPhotograph(ben, { position: 1 });
    const caseId = await report(ada, ben, { source: "photo", photo, category: "stolen_photographs" });
    await asMember(ben, (tx) => call(tx, sql`app.remove_photo(${photo}::uuid)`));
    const own = await asMember(ben, (tx) => tx.selectFrom("photos").select("id").execute());
    expect(own.map((row) => row.id)).not.toContain(photo);
    const kept = () => asSystem((tx) => tx.selectFrom("photos").select(["removed_at", "audience"]).where("id", "=", photo).executeTakeFirst());
    expect(await kept()).toMatchObject({ audience: "hidden" });
    await asSystem((tx) => call(tx, sql`app.run_retention(false)`));
    expect(await kept()).toBeDefined();
    await step(colleague.moderator, caseId, "close", "Confirmed as stolen and removed.");
    await asSystem((tx) => call(tx, sql`app.run_retention(false)`));
    expect(await kept()).toBeUndefined();
    const queued = await asSystem((tx) => tx.selectFrom("media_deletions").select("storage_key").execute());
    expect(queued.length).toBeGreaterThan(0);
  });
});

describe("decisions", () => {
  it("can be made only by the roles meant to make them", async () => {
    const attempt = (by: string, kind: "warning" | "suspension" | "ban") => refusal(decide(ben, { kind, by, days: kind === "suspension" ? 7 : undefined }));
    expect(await attempt(colleague.moderator, "warning")).toBe("allowed");
    expect(await attempt(colleague.moderator, "suspension")).toBe("not_permitted");
    for (const role of ["support", "finance", "analyst"] as const) expect(await attempt(colleague[role], "warning")).toBe("not_permitted");
    expect(await attempt(colleague.safety_lead, "ban")).toBe("allowed");
    expect(await standingOf(ben)).toBe("banned");
  });

  it("are explained to the member and recorded with a reason they do not see", async () => {
    const action = await decide(ben, { kind: "suspension", days: 7 });
    const seen = await asMember(ben, (tx) => tx.selectFrom("enforcement_actions").select(["id", "kind", "member_message", "ends_at"]).execute());
    expect(seen).toMatchObject([{ id: action, kind: "suspension", member_message: "What they will read" }]);
    expect(await refusal(asMember(ben, (tx) => tx.selectFrom("enforcement_actions").select("created_by").execute()))).toBe("no_privilege");
    expect(await audited("member.suspension", ben)).toMatchObject([{ reason: "A reason for colleagues" }]);
  });

  it("cannot be made about oneself, nor about a colleague by anyone but the owner", async () => {
    expect(await refusal(decide(colleague.safety_lead, { kind: "warning" }))).toBe("not_permitted");
    const other = await newColleague("support");
    expect(await refusal(decide(other, { kind: "suspension", days: 3 }))).toBe("not_permitted");
    expect(await refusal(decide(other, { kind: "suspension", days: 3, by: colleague.owner }))).toBe("allowed");
  });

  it("stop somebody from acting, at once", async () => {
    const conversation = await connect(ada, ben);
    await decide(ben, { kind: "restriction" });
    expect(await refusal(write(ben, conversation))).toBe("account_restricted");
    await decide(ben, { kind: "suspension", days: 7 });
    expect(await refusal(write(ben, conversation))).toBe("account_unavailable");
    expect(await refusal(write(ada, conversation))).toBe("member_unavailable");
  });

  it("end by themselves on the day they were given, and leave a pause as it was", async () => {
    await settle(ben, { paused_at: new Date() });
    const action = await decide(ben, { kind: "suspension", days: 7 });
    expect(await standingOf(ben)).toBe("suspended");
    await asSystem((tx) => tx.updateTable("enforcement_actions").set({ ends_at: new Date(Date.now() - 1000) }).where("id", "=", action).execute());
    expect(await asSystem((tx) => call<number>(tx, sql`app.lift_expired_suspensions()`))).toBe(1);
    expect(await standingOf(ben)).toBe("paused");
    expect(await asSystem((tx) => call<number>(tx, sql`app.lift_expired_suspensions()`))).toBe(0);
  });

  it("do not stop somebody’s account from being erased when they have asked for that", async () => {
    await settle(ben, { deletion_due_at: new Date(Date.now() + 864e5) });
    await decide(ben, { kind: "ban" });
    expect(await standingOf(ben)).toBe("deletion_scheduled");
    await settle(ben, { deletion_due_at: new Date(Date.now() - 1000) });
    await asSystem((tx) => call(tx, sql`app.run_retention(false)`));
    expect(await standingOf(ben)).toBeUndefined();
  });

  it("wait for an open emergency before an account is erased", async () => {
    const caseId = await report(ada, ben, { category: "underage" });
    await settle(ben, { deletion_due_at: new Date(Date.now() - 1000) });
    await asSystem((tx) => call(tx, sql`app.run_retention(false)`));
    expect(await standingOf(ben)).toBe("deletion_scheduled");
    await step(colleague.safety_lead, caseId, "close", "Reported to the authorities.");
    await asSystem((tx) => call(tx, sql`app.run_retention(false)`));
    expect(await standingOf(ben)).toBeUndefined();
    // The case is kept, without a name.
    expect((await theCase(caseId)).subject_id).toBeNull();
  });
});

describe("appeals", () => {
  const appeal = (who: string, action: string) => asMember(who, (tx) => call(tx, sql`app.submit_appeal(${action}::uuid, 'I would like somebody to look again.')`));
  const pending = (action: string) => asSystem(async (tx) => (await tx.selectFrom("appeals").select("id").where("action_id", "=", action).executeTakeFirstOrThrow()).id);
  const answer = (who: string, id: string, overturn: boolean) => asked(who, sql`app.decide_appeal(${id}::uuid, ${overturn}, 'Having read all of it again.')`);

  it("are open to the person concerned, once for each decision", async () => {
    const action = await decide(ben, { kind: "suspension", days: 7 });
    expect(await refusal(appeal(ada, action))).toBe("not_found");
    await appeal(ben, action);
    expect(await refusal(appeal(ben, action))).toBe("appeal_exists");
  });

  it("are never decided by whoever made the first decision", async () => {
    const action = await decide(ben, { kind: "suspension", days: 7, by: colleague.safety_lead });
    await appeal(ben, action);
    const id = await pending(action);
    expect(await refusal(answer(colleague.safety_lead, id, false))).toBe("appeal_needs_second_person");
    expect(await refusal(answer(colleague.moderator, id, false))).toBe("not_permitted");
    await answer(colleague.owner, id, true);
    expect(await standingOf(ben)).toBe("active");
    expect(await refusal(answer(colleague.owner, id, false))).toBe("not_found");
    const seen = await asMember(ben, (tx) => tx.selectFrom("appeals").select(["status", "decision_note"]).executeTakeFirstOrThrow());
    expect(seen).toEqual({ status: "overturned", decision_note: "Having read all of it again." });
  });

  it("won against one decision leave any other standing", async () => {
    const suspension = await decide(ben, { kind: "suspension", days: 30 });
    const ban = await decide(ben, { kind: "ban" });
    await appeal(ben, ban);
    await answer(colleague.owner, await pending(ban), true);
    expect(await standingOf(ben)).toBe("suspended");
    await appeal(ben, suspension);
    await answer(colleague.owner, await pending(suspension), true);
    expect(await standingOf(ben)).toBe("active");
  });
});

describe("working on a case", () => {
  it("records who did what, and a closed case takes only a note or a reopening", async () => {
    const caseId = await report(ada, ben);
    await step(colleague.moderator, caseId, "assign");
    expect(await theCase(caseId)).toMatchObject({ status: "in_review", assigned_to: colleague.moderator });
    expect(await refusal(step(colleague.moderator, caseId, "note", "short"))).toBe("reason_required");
    await step(colleague.moderator, caseId, "escalate", "Needs a second opinion today.");
    expect(await theCase(caseId)).toMatchObject({ status: "escalated", priority: "emergency" });
    await step(colleague.safety_lead, caseId, "close", "Settled between them.");
    expect(await refusal(step(colleague.moderator, caseId, "assign"))).toBe("case_closed");
    await step(colleague.moderator, caseId, "reopen", "More has come in.");
    const events = await asStaff(colleague.moderator, (tx) => tx.selectFrom("case_events").select("kind").where("case_id", "=", caseId).orderBy("id").execute());
    expect(events.map((event) => event.kind)).toEqual(["opened", "assigned", "escalated", "closed", "reopened"]);
    expect(await refusal(step(colleague.support, caseId, "assign"))).toBe("not_permitted");
  });
});

describe("an emergency", () => {
  /** Who has been written to about this case, by role, and what they were told. */
  const alerts = (caseId: string) =>
    asSystem(async (tx) => {
      const rows = await tx.selectFrom("email_outbox").select(["user_id", "payload"]).where("template", "=", "staff_emergency").orderBy("created_at").execute();
      const about = rows.filter(({ payload }) => (payload as { path?: string }).path === `/admin/cases/${caseId}`);
      const roleOf = new Map(Object.entries(colleague).map(([role, id]) => [id, role]));
      return about.map(({ user_id, payload }) => ({ to: user_id ? roleOf.get(user_id) : (payload as { to?: string }).to, payload })).sort((a, b) => a.to!.localeCompare(b.to!));
    });
  const told = async (caseId: string) => (await alerts(caseId)).map(({ to }) => to);
  /** As if the last alert had been sent that long ago. */
  const later = (caseId: string, minutes: number) =>
    asSystem((tx) => tx.updateTable("case_events").set({ created_at: new Date(Date.now() - minutes * 60_000) }).where("case_id", "=", caseId).where("kind", "=", "alerted").execute());
  const open = (category: "underage" | "harassment") => asSystem((tx) => openCase(tx, { subjectId: ben, category, details: "Found by a check" }));

  it("is sent at once to everyone who may act on it, without saying what it is about", async () => {
    const caseId = await report(ada, ben, { category: "immediate_danger" });
    const { reference } = await theCase(caseId);
    await alertAboutReport(reference);
    const sent = await alerts(caseId);
    expect(sent.map(({ to }) => to)).toEqual(["owner", "safety_lead"]);
    expect(sent[0]!.payload).toEqual({ path: `/admin/cases/${caseId}`, reference, hours: 1 });
    const events = await asSystem((tx) => tx.selectFrom("case_events").select(["kind", "body"]).where("case_id", "=", caseId).orderBy("id").execute());
    expect(events.at(-1)).toEqual({ kind: "alerted", body: "Emailed to 2 colleagues." });
    // More reports about the same person within minutes don't write again.
    await alertAboutReport(reference);
    expect(await told(caseId)).toHaveLength(2);
  });

  it("also reaches the on-call address, when there is one", async () => {
    Object.assign(env(), { safetyAlertEmails: ["pager@example.test"] });
    try {
      const caseId = await open("underage");
      expect(await told(caseId)).toEqual(["owner", "pager@example.test", "safety_lead"]);
    } finally {
      Object.assign(env(), { safetyAlertEmails: [] });
    }
  });

  it("is only for emergencies", async () => {
    const caseId = await report(ada, ben, { category: "harassment" });
    await alertAboutReport((await theCase(caseId)).reference);
    expect(await told(caseId)).toEqual([]);
  });

  it("found by a check raises a lesser case that was already open", async () => {
    const caseId = await open("harassment");
    expect(await open("underage")).toBe(caseId);
    const item = await theCase(caseId);
    expect(item).toMatchObject({ priority: "emergency", category: "underage" });
    expect((new Date(item.due_at).getTime() - Date.now()) / 36e5).toBeLessThanOrEqual(1);
    expect(await told(caseId)).toEqual(["owner", "safety_lead"]);
    // And something lesser afterwards does not lower it.
    await open("harassment");
    expect(await theCase(caseId)).toMatchObject({ priority: "emergency", category: "underage" });
  });

  it("is repeated every half hour until somebody takes it", async () => {
    const caseId = await open("underage");
    await remindTeam();
    expect(await told(caseId)).toHaveLength(2);
    await later(caseId, 31);
    await remindTeam();
    const second = await alerts(caseId);
    expect(second).toHaveLength(4);
    expect(second.filter(({ payload }) => (payload as { variant?: string }).variant === "again")).toHaveLength(2);
    await later(caseId, 31);
    await step(colleague.safety_lead, caseId, "assign");
    await remindTeam();
    expect(await told(caseId)).toHaveLength(4);
  });

  it("passed on by a colleague reaches everyone else, however recent the last alert", async () => {
    const caseId = await open("underage");
    await step(colleague.safety_lead, caseId, "escalate", "Needs the owner today.");
    await asSystem((tx) => alertTeam(tx, caseId, "escalated", colleague.safety_lead));
    expect(await told(caseId)).toEqual(["owner", "owner", "safety_lead"]);
  });
});

describe("contact details", () => {
  it("are shown to a role that may, for a stated reason, and it is recorded", async () => {
    const reveal = (who: string, why: string) => asStaff(who, (tx) => rowsOf<{ email: string; birth_date: string }>(tx, sql`app.reveal_contact(${ben}::uuid, ${why})`));
    expect(await refusal(reveal(colleague.moderator, "Needed for a report"))).toBe("not_permitted");
    expect(await refusal(reveal(colleague.safety_lead, ""))).toBe("reason_required");
    const [row] = await reveal(colleague.safety_lead, "Requested by the police, ref 44");
    expect(row).toMatchObject({ birth_date: "1988-05-14" });
    expect(await audited("member.contact_revealed", ben)).toMatchObject([{ actor_id: colleague.safety_lead, reason: "Requested by the police, ref 44" }]);
  });
});

describe("identity decisions", () => {
  it("are made once, by a reviewer, and tell the member", async () => {
    const waiting = await asSystem(async (tx) => (await tx.selectFrom("verifications").select("id").where("user_id", "=", sample("oliver")).executeTakeFirstOrThrow()).id);
    const choose = (who: string) => asked(who, sql`app.decide_verification(${waiting}::uuid, true, 'Matches the document')`);
    expect(await refusal(choose(colleague.support))).toBe("not_permitted");
    await choose(colleague.moderator);
    expect(await refusal(choose(colleague.moderator))).toBe("not_found");
    const notice = await asMember(sample("oliver"), (tx) => tx.selectFrom("notifications").select("data").where("kind", "=", "verification").orderBy("created_at", "desc").executeTakeFirstOrThrow());
    expect(notice.data).toEqual({ approved: true });
  });
});

describe("the audit log", () => {
  const check = () => asStaff(colleague.owner, async (tx) => (await rowsOf<{ checked: number; first_broken: number | null }>(tx, sql`app.verify_audit_chain()`))[0]!);

  it("cannot be changed or cut, by staff or by the server itself", async () => {
    await decide(ben, { kind: "warning" });
    const attempts = [
      () => asStaff(colleague.owner, (tx) => sql`update app.audit_log set reason = 'nothing happened'`.execute(tx)),
      () => asStaff(colleague.owner, (tx) => sql`delete from app.audit_log`.execute(tx)),
    ];
    for (const attempt of attempts) expect(await refusal(attempt())).toBe("no_privilege");
    await expect(asSystem((tx) => sql`update app.audit_log set reason = 'nothing happened'`.execute(tx))).rejects.toThrow();
    await expect(asSystem((tx) => sql`delete from app.audit_log`.execute(tx))).rejects.toThrow();
    await expect(asSystem((tx) => sql`truncate app.audit_log`.execute(tx))).rejects.toThrow("append-only");
    expect((await check()).first_broken).toBeNull();
  });

  it("shows where somebody with the keys to the database changed, removed or added something", async () => {
    const root = await database();
    await decide(ben, { kind: "warning" });
    await decide(ada, { kind: "warning" });
    const entry = await root.withSchema("app").selectFrom("audit_log").select("position").where("target_id", "=", ben).where("action", "=", "member.warning").executeTakeFirstOrThrow();
    const place = Number(entry.position);
    const says = async (reason: string) => { await sql`update app.audit_log set reason = ${reason} where position = ${place}`.execute(root); };
    await sql`alter table app.audit_log disable trigger user`.execute(root);
    await says("A different reason");
    expect((await check()).first_broken).toBe(place);
    await says("A reason for colleagues");
    expect((await check()).first_broken).toBeNull();

    await sql`create table app.put_aside as select * from app.audit_log where position = ${place}`.execute(root);
    await sql`delete from app.audit_log where position = ${place}`.execute(root);
    expect((await check()).first_broken).toBe(place + 1);
    await sql`insert into app.audit_log overriding system value select * from app.put_aside`.execute(root);
    await sql`drop table app.put_aside`.execute(root);
    expect((await check()).first_broken).toBeNull();

    await sql`insert into app.audit_log (actor_kind, action) values ('system', 'member.warning')`.execute(root);
    expect((await check()).first_broken).toBe(place + 2);
    await sql`delete from app.audit_log where position is null`.execute(root);
    await sql`alter table app.audit_log enable trigger user`.execute(root);
    expect((await check()).first_broken).toBeNull();
  });
});

describe("staff access", () => {
  const change = (by: string, who: string, role: string, active = true) =>
    asked(by, sql`app.set_staff(${who}::uuid, ${role}::app.staff_role, 'Somebody', ${active}, 'Changing the rota')`);

  it("is given and taken by the owner, never by oneself, and ends at once", async () => {
    const person = await newMember({ onboarded: false, verified: false });
    expect(await refusal(change(colleague.safety_lead, person, "moderator"))).toBe("not_permitted");
    expect(await refusal(change(colleague.owner, colleague.owner, "analyst"))).toBe("not_permitted");
    await change(colleague.owner, person, "moderator");
    const cases = () => asStaff(person, (tx) => tx.selectFrom("moderation_cases").select("id").execute());
    expect((await cases()).length).toBeGreaterThan(0);
    await change(colleague.owner, person, "moderator", false);
    expect(await cases()).toEqual([]);
  });
});

it("priority support goes first, and safety goes before it whoever is asking", async () => {
  const priority = async (topic: string) => {
    const id = await asMember(ben, (tx) => call<string>(tx, sql`app.open_ticket(${topic}, 'A question', 'Something to ask about')`));
    return asStaff(colleague.support, async (tx) => (await tx.selectFrom("support_tickets").select("priority").where("id", "=", id).executeTakeFirstOrThrow()).priority);
  };
  expect(await priority("membership")).toBe("routine");
  expect(await priority("safety")).toBe("urgent");
  await givePlan(ben, "elite");
  expect(await priority("membership")).toBe("urgent");
});
