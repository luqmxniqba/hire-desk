import { beforeEach, describe, expect, it } from "vitest";
import { seal } from "@/server/crypto";
import { asMember, asStaff, asSystem, call, rowsOf, sql } from "@/server/db";
import { alertAboutMessage } from "@/server/safety/alert";
import { colleague, connect, newMember, newPhotograph, refusal, report, write } from "../support/people";

const step = (who: string, caseId: string, action: string, note = "", assignee: string | null = null) =>
  asStaff(who, (tx) => call<string | null>(tx, sql`app.update_case(${caseId}::uuid, ${action}, ${note}, ${assignee}::uuid)`));
const theCase = (id: string) => asSystem((tx) => tx.selectFrom("moderation_cases").selectAll().where("id", "=", id).executeTakeFirstOrThrow());
const reportOf = (caseId: string) => asSystem((tx) => tx.selectFrom("reports").select(["id", "subject_id", "removed_at", "status"]).where("case_id", "=", caseId).executeTakeFirstOrThrow());
const history = (caseId: string) =>
  asSystem(async (tx) => (await tx.selectFrom("case_events").select("kind").where("case_id", "=", caseId).orderBy("id").execute()).map(({ kind }) => kind));
const writeTo = (who: string, reportId: string, text = "Are you somewhere safe?") =>
  asStaff(who, async (tx) => (await rowsOf<{ ticket_id: string; member_id: string | null }>(tx, sql`app.write_to_reporter(${reportId}::uuid, 'Your report', ${text})`))[0]!);
const answer = (who: string, reference: string, text = "Yes, at a friend’s.") => asMember(who, (tx) => call<string>(tx, sql`app.write_about_report(${reference}, 'Your report', ${text})`));
/** What somebody can read of a conversation: a member's own, or what a colleague's role allows. */
const readBy = (who: "member" | "staff", id: string, ticket: string) =>
  (who === "member" ? asMember : asStaff)(id, async (tx) =>
    (await tx.selectFrom("support_messages").select("body").where("ticket_id", "=", ticket).orderBy("id").execute()).map(({ body }) => body));
const contact = (category: string) =>
  asSystem(async (tx) => {
    const reference = await call<string>(tx, sql`app.receive_contact('Jo', ${seal("jo@example.test", "note", "contact")}, 'en', 'safety', 'A report', 'Someone is using my photographs', ${category}::app.report_category)`);
    return (await tx.selectFrom("support_tickets").select(["id", "case_id"]).where("reference", "=", reference).executeTakeFirstOrThrow()) as { id: string; case_id: string };
  });

let ada: string;
let ben: string;
beforeEach(async () => {
  ada = await newMember({ name: "Ada", gender: "woman" });
  ben = await newMember({ name: "Ben", gender: "man" });
});

describe("what is said about a case", () => {
  it("is between whoever reported it and the people who work on cases", async () => {
    const caseId = await report(ada, ben);
    const sent = await writeTo(colleague.moderator, (await reportOf(caseId)).id);
    expect(sent.member_id).toBe(ada);
    // Writing is a first response, and takes the case.
    expect(await theCase(caseId)).toMatchObject({ status: "in_review", assigned_to: colleague.moderator });
    expect((await theCase(caseId)).first_response_at).not.toBeNull();
    const notices = await asMember(ada, (tx) => tx.selectFrom("notifications").select(["kind", "subject_id"]).execute());
    expect(notices).toEqual([{ kind: "support", subject_id: sent.ticket_id }]);

    expect(await answer(ada, (await theCase(caseId)).reference)).toBe(sent.ticket_id);
    const said = ["Are you somewhere safe?", "Yes, at a friend’s."];
    expect(await readBy("member", ada, sent.ticket_id)).toEqual(said);
    for (const role of ["owner", "safety_lead", "moderator"] as const) expect(await readBy("staff", colleague[role], sent.ticket_id), role).toEqual(said);
    for (const role of ["support", "finance", "analyst"] as const) expect(await readBy("staff", colleague[role], sent.ticket_id), role).toEqual([]);
    expect(await readBy("member", ben, sent.ticket_id)).toEqual([]);
    expect(await history(caseId)).toEqual(["opened", "wrote", "replied"]);
    // Support can't answer in it either, and a second message goes to the same place.
    expect(await refusal(asStaff(colleague.safety_lead, (tx) => call(tx, sql`app.reply_to_ticket(${sent.ticket_id}::uuid, 'Hello')`)))).toBe("not_found");
    expect((await writeTo(colleague.moderator, (await reportOf(caseId)).id, "Thank you.")).ticket_id).toBe(sent.ticket_id);
  });

  it("can only be started by somebody who made that report, or works on cases", async () => {
    const caseId = await report(ada, ben);
    const { reference } = await theCase(caseId);
    expect(await refusal(answer(ben, reference))).toBe("not_found");
    expect(await refusal(answer(await newMember(), reference))).toBe("not_found");
    expect(await refusal(writeTo(colleague.support, (await reportOf(caseId)).id))).toBe("not_permitted");
  });

  it("reaches somebody without an account by email, and nobody once they have left", async () => {
    const outside = await contact("impersonation");
    const { id } = await reportOf(outside.case_id);
    expect(await writeTo(colleague.moderator, id)).toEqual({ ticket_id: outside.id, member_id: null });
    // What they add from the contact form joins the same case.
    await asSystem((tx) => call(tx, sql`app.continue_ticket(${outside.id}::uuid, null, 'Here is the original')`));
    expect(await history(outside.case_id)).toEqual(["opened", "wrote", "replied"]);
    expect(await refusal(asMember(ada, (tx) => call(tx, sql`app.add_to_ticket(${outside.id}::uuid, 'Let me in')`)))).toBe("not_found");
    const caseId = await report(ada, ben);
    const theirs = await reportOf(caseId);
    await asSystem((tx) => tx.deleteFrom("accounts").where("id", "=", ada).execute());
    expect(await refusal(writeTo(colleague.moderator, theirs.id))).toBe("member_unavailable");
  });

  it("is deleted with the case", async () => {
    const caseId = await report(ada, ben);
    const sent = await writeTo(colleague.moderator, (await reportOf(caseId)).id);
    await step(colleague.moderator, caseId, "close", "Nothing further to do.");
    await asSystem(async (tx) => {
      await tx.updateTable("moderation_cases").set({ closed_at: new Date(Date.now() - 731 * 864e5) }).where("id", "=", caseId).execute();
      await call(tx, sql`app.run_retention(false)`);
    });
    expect(await asSystem((tx) => tx.selectFrom("support_tickets").select("id").where("id", "=", sent.ticket_id).execute())).toEqual([]);
  });

  it("tells whoever has an emergency, and everyone who may act on it, each time there is more", async () => {
    const caseId = await report(ada, ben, { category: "immediate_danger" });
    await step(colleague.moderator, caseId, "assign");
    const ticket = await answer(ada, (await theCase(caseId)).reference, "He has just rung the bell.");
    await alertAboutMessage(ticket);
    await alertAboutMessage(ticket);
    const sent = await asSystem((tx) => tx.selectFrom("email_outbox").select(["user_id", "payload"]).where("template", "=", "staff_emergency").execute());
    const about = sent.filter(({ payload }) => (payload as { path: string }).path === `/admin/cases/${caseId}`);
    expect(about.map(({ user_id }) => user_id).sort()).toEqual([colleague.moderator, colleague.owner, colleague.safety_lead].flatMap((id) => [id, id]).sort());
    expect(JSON.stringify(about)).not.toContain("bell");
    expect(about.every(({ payload }) => (payload as { variant?: string }).variant === "reply")).toBe(true);
  });
});

describe("asking us to look again", () => {
  it("opens the case for anyone but the person who closed it", async () => {
    const caseId = await report(ada, ben);
    await step(colleague.moderator, caseId, "close", "Nothing in the messages supports it.");
    const { reference } = await theCase(caseId);
    await answer(ada, reference, "You missed the voice notes I described.");
    expect(await theCase(caseId)).toMatchObject({ status: "open", assigned_to: null, closed_at: null, outcome: null, closed_by: colleague.moderator });
    expect((await reportOf(caseId)).status).toBe("open");
    expect(await history(caseId)).toEqual(["opened", "closed", "replied", "reopened"]);
    const mine = await asMember(ada, (tx) => rowsOf<{ closed: boolean }>(tx, sql`app.my_reports()`));
    expect(mine).toMatchObject([{ closed: false }]);

    const second = "case_needs_second_person";
    expect(await refusal(step(colleague.moderator, caseId, "assign"))).toBe(second);
    expect(await refusal(step(colleague.safety_lead, caseId, "assign", "", colleague.moderator))).toBe(second);
    expect(await refusal(step(colleague.moderator, caseId, "close", "Still nothing in it."))).toBe(second);
    expect(await refusal(writeTo(colleague.moderator, (await reportOf(caseId)).id))).toBe(second);
    expect(await refusal(step(colleague.moderator, caseId, "note", "Here is what I looked at."))).toBe("allowed");
    expect(await refusal(step(colleague.safety_lead, caseId, "assign"))).toBe("allowed");
    expect(await refusal(step(colleague.safety_lead, caseId, "close", "Read again. The first decision was right."))).toBe("allowed");
  });

  it("isn't needed when a colleague reopens a case of their own accord", async () => {
    const caseId = await report(ada, ben);
    await step(colleague.moderator, caseId, "close", "Nothing in the messages supports it.");
    await step(colleague.moderator, caseId, "reopen", "Another report mentions the same thing.");
    // What was reported is evidence again.
    expect((await reportOf(caseId)).status).toBe("in_review");
    expect(await refusal(step(colleague.moderator, caseId, "close", "Settled now."))).toBe("allowed");
  });
});

describe("taking something down", () => {
  const words = JSON.stringify({ en: "It seems to have been taken from somewhere else.", es: "Parece que procede de otro sitio." });
  const takeDown = (who: string, reportId: string) =>
    asStaff(who, (tx) =>
      rowsOf<{ owner_id: string; conversation_id: string | null; message_id: string | null; decided: boolean }>(
        tx, sql`app.take_down(${reportId}::uuid, 'copied', ${words}::jsonb, 'Matches the originals they sent us.')`));

  it("hides a photograph from everybody, tells its owner why, and can be appealed", async () => {
    const photo = await newPhotograph(ben);
    const caseId = await report(ada, ben, { category: "stolen_photographs", source: "photo", photo });
    const { id } = await reportOf(caseId);
    expect(await refusal(takeDown(colleague.support, id))).toBe("not_permitted");
    expect(await takeDown(colleague.moderator, id)).toEqual([{ owner_id: ben, conversation_id: null, message_id: null, decided: true }]);
    const status = () => asSystem(async (tx) => (await tx.selectFrom("photos").select("status").where("id", "=", photo).executeTakeFirstOrThrow()).status);
    expect(await status()).toBe("rejected");
    expect((await reportOf(caseId)).removed_at).not.toBeNull();
    expect(await refusal(takeDown(colleague.moderator, id))).toBe("not_found");

    const [decision] = await asMember(ben, (tx) => tx.selectFrom("enforcement_actions").select(["id", "kind", "member_message"]).execute());
    expect(decision).toMatchObject({ kind: "photo_removal", member_message: "It seems to have been taken from somewhere else." });
    expect(await asMember(ben, (tx) => tx.selectFrom("notifications").select(["kind", "data"]).execute())).toEqual([{ kind: "safety", data: { action: "photo_removal" } }]);
    await asMember(ben, (tx) => call(tx, sql`app.submit_appeal(${decision!.id}::uuid, 'I took it myself, in 2019.')`));
    const appeal = await asSystem((tx) => tx.selectFrom("appeals").select("id").where("action_id", "=", decision!.id).executeTakeFirstOrThrow());
    await asStaff(colleague.safety_lead, (tx) => call(tx, sql`app.decide_appeal(${appeal.id}::uuid, true, 'You sent us the original.')`));
    expect(await status()).toBe("approved");
  });

  it("explains itself in the language of whoever put the photograph up", async () => {
    await asSystem((tx) => tx.updateTable("accounts").set({ locale: "es" }).where("id", "=", ben).execute());
    const photo = await newPhotograph(ben);
    await takeDown(colleague.moderator, (await reportOf(await report(ada, ben, { category: "stolen_photographs", source: "photo", photo }))).id);
    expect(await asMember(ben, (tx) => tx.selectFrom("enforcement_actions").select("member_message").execute())).toEqual([{ member_message: "Parece que procede de otro sitio." }]);
  });

  it("removes a message and its picture from the conversation, and keeps the evidence", async () => {
    const conversation = await connect(ada, ben);
    await write(ada, conversation);
    const { message_id } = await write(ben, conversation, "", { kind: "image" });
    const seenBy = (person: string) =>
      asMember(person, (tx) =>
        tx.selectFrom("messages as m").leftJoin("message_attachments as a", "a.message_id", "m.id").select(["m.state", "a.width"]).where("m.id", "=", message_id).execute());
    expect(await seenBy(ada)).toEqual([{ state: "delivered", width: 800 }]);
    const caseId = await report(ada, ben, { category: "unwanted_images", source: "message", message: message_id, evidence: seal("sealed", "evidence", "report") });
    const { id } = await reportOf(caseId);
    expect(await takeDown(colleague.moderator, id)).toEqual([{ owner_id: ben, conversation_id: conversation, message_id, decided: false }]);
    // Whoever received it no longer sees it at all, and whoever sent it sees that it was removed.
    expect(await seenBy(ada)).toEqual([]);
    expect(await seenBy(ben)).toEqual([{ state: "removed", width: null }]);
    const [evidence] = await asStaff(colleague.moderator, (tx) => rowsOf<{ sealed: string }>(tx, sql`app.read_evidence(${id}::uuid, 'Checking what was removed')`));
    expect(evidence!.sealed).toBeTruthy();
    expect(await history(caseId)).toEqual(["opened", "removed"]);
  });

  it("is a review, and no decision about the member, when nobody had seen the photograph yet", async () => {
    const photo = await newPhotograph(ben);
    await asSystem((tx) => tx.updateTable("photos").set({ status: "pending" }).where("id", "=", photo).execute());
    await asStaff(colleague.moderator, (tx) => call(tx, sql`app.review_photo(${photo}::uuid, false, 'unclear', '{"en":"Too dark"}'::jsonb)`));
    expect(await asMember(ben, (tx) => tx.selectFrom("enforcement_actions").select("id").execute())).toEqual([]);
    expect(await asMember(ben, (tx) => tx.selectFrom("notifications").select("kind").execute())).toEqual([{ kind: "photo" }]);
  });
});

describe("a report that didn’t start as one", () => {
  it("is passed on by Support, who then can’t read it any more", async () => {
    const ticket = await asMember(ada, (tx) => call<string>(tx, sql`app.open_ticket('other', 'A question', 'How do I hide my profile?')`));
    await asMember(ada, (tx) => call(tx, sql`app.add_to_ticket(${ticket}::uuid, 'Somebody from here is outside my flat')`));
    const pass = (who: string) => asStaff(who, (tx) => call<string>(tx, sql`app.pass_to_safety(${ticket}::uuid, 'immediate_danger', 'They are frightened. Please ring them.')`));
    expect(await refusal(pass(colleague.finance))).toBe("not_permitted");
    const caseId = await pass(colleague.support);
    expect(await theCase(caseId)).toMatchObject({ priority: "emergency", category: "immediate_danger", status: "open", subject_id: null });
    expect(await readBy("staff", colleague.support, ticket)).toEqual([]);
    expect(await readBy("staff", colleague.moderator, ticket)).toHaveLength(2);
    const { details } = await asSystem((tx) => tx.selectFrom("reports").select("details").where("case_id", "=", caseId).executeTakeFirstOrThrow());
    expect(details).toBe("Somebody from here is outside my flat");
    expect(await refusal(pass(colleague.support))).toBe("not_found");
  });

  it("can be tied to the member it turns out to be about, once", async () => {
    const { case_id: caseId } = await contact("impersonation");
    const name = (who: string, member: string) => asStaff(who, (tx) => call(tx, sql`app.name_subject(${caseId}::uuid, ${member}::uuid, 'The same photographs')`));
    expect(await refusal(name(colleague.support, ben))).toBe("not_permitted");
    await name(colleague.moderator, ben);
    expect((await theCase(caseId)).subject_id).toBe(ben);
    expect((await reportOf(caseId)).subject_id).toBe(ben);
    expect(await refusal(name(colleague.moderator, ada))).toBe("not_found");
    const own = await asMember(ada, (tx) => call<string>(tx, sql`app.open_ticket('safety', 'A question', 'Someone is bothering me')`));
    const passed = await asStaff(colleague.support, (tx) => call<string>(tx, sql`app.pass_to_safety(${own}::uuid, 'harassment', 'Please have a look.')`));
    expect(await refusal(asStaff(colleague.moderator, (tx) => call(tx, sql`app.name_subject(${passed}::uuid, ${ada}::uuid, 'A slip of the hand')`)))).toBe("member_unavailable");
  });
});
