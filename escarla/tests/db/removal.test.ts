import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { seal, unseal } from "@/server/crypto";
import { asMember, asStaff, asSystem, call, rowsOf, sql } from "@/server/db";
import { sweepDeletedMedia } from "@/server/photos";
import { alertAboutReport, remindTeam } from "@/server/safety/alert";
import { mediaStore } from "@/server/storage";
import { colleague, connect, newMember, newPhotograph, refusal, report, write, type Look } from "../support/people";

/**
 * An intimate picture has to be gone within 48 hours once somebody in it asks, with every copy, and
 * what was reported to the authorities has to be kept, whatever anybody deletes in the meantime.
 */

type Down = { owner_id: string; conversation_id: string | null; message_id: string | null; decided: boolean };
const words = JSON.stringify({ en: "It’s too revealing for a profile.", es: "Es demasiado explícita para un perfil." });
const ago = (days: number) => new Date(Date.now() - days * 864e5);
const hoursUntil = (date: Date | null) => Math.round((new Date(date!).getTime() - Date.now()) / 36e5);

/** 64 bits, of which the first `different` aren't what they were. */
const drawn = "0110".repeat(16);
const nearly = (different: number) => [...drawn].map((bit, at) => (at < different ? (bit === "0" ? "1" : "0") : bit)).join("");
const look = (): Look => ({ content: randomUUID(), bits: [...randomUUID().replaceAll("-", "")].map((digit) => parseInt(digit, 16).toString(2).padStart(4, "0")).join("").slice(0, 64) });

const theCase = (id: string) => asSystem((tx) => tx.selectFrom("moderation_cases").selectAll().where("id", "=", id).executeTakeFirstOrThrow());
const reportsIn = (caseId: string) => asSystem((tx) => tx.selectFrom("reports").selectAll().where("case_id", "=", caseId).orderBy("created_at").execute());
const photo = (id: string) => asSystem((tx) => tx.selectFrom("photos").select(["status", "removed_at"]).where("id", "=", id).executeTakeFirst());
const history = (caseId: string) => asSystem((tx) => tx.selectFrom("case_events").select(["kind", "body"]).where("case_id", "=", caseId).orderBy("id").execute());
const known = (seen: Look) => asSystem((tx) => call<boolean>(tx, sql`app.picture_was_removed(${seen.content!}, ${seen.bits!}::bit(64))`));
const retention = () => asSystem((tx) => call<Record<string, number>>(tx, sql`app.run_retention(false)`));
const step = (who: string, caseId: string, action: string, note = "") => asStaff(who, (tx) => call(tx, sql`app.update_case(${caseId}::uuid, ${action}, ${note}, null)`));
const takeDown = (reportId: string, { who = colleague.moderator, everywhere = false, photograph = null as string | null } = {}) =>
  asStaff(who, (tx) => rowsOf<Down>(tx, sql`app.take_down(${reportId}::uuid, 'revealing', ${words}::jsonb, 'It is what they say it is.', ${everywhere}, ${photograph}::uuid)`));
const writeTo = (who: string, reportId: string) => asStaff(who, (tx) => rowsOf(tx, sql`app.write_to_reporter(${reportId}::uuid, 'Your report', 'It shows somebody else.')`));

let ada: string;
let ben: string;
beforeEach(async () => {
  ada = await newMember({ name: "Ada", gender: "woman" });
  ben = await newMember({ name: "Ben", gender: "man" });
});

const ask = async (photograph?: string, from = ada, pictured: "self" | "represented" = "self") => {
  const caseId = await report(from, ben, { category: "intimate_image_abuse", pictured, ...(photograph ? { source: "photo", photo: photograph } : {}) });
  return { caseId, reportId: (await reportsIn(caseId)).at(-1)!.id };
};

describe("asking for an intimate picture of you to go", () => {
  it("has a case of its own, with the deadline the law sets", async () => {
    const other = await report(await newMember(), ben);
    const { caseId } = await ask();
    expect(caseId).not.toBe(other);
    const item = await theCase(caseId);
    expect(item).toMatchObject({ category: "intimate_image_abuse", priority: "urgent" });
    expect(hoursUntil(item.remove_by)).toBe(48);
    // A second picture joins it. Somebody else’s request doesn’t, and neither does any other report.
    expect((await ask()).caseId).toBe(caseId);
    expect((await ask(undefined, await newMember(), "represented")).caseId).not.toBe(caseId);
    expect(await report(await newMember(), ben)).toBe(other);
    expect((await reportsIn(caseId)).map(({ pictured }) => pictured)).toEqual(["self", "self"]);
  });

  it("isn’t what a report about somebody else’s picture does, or one about anything else", async () => {
    const bystander = await report(ada, ben, { category: "intimate_image_abuse" });
    expect((await theCase(bystander)).remove_by).toBeNull();
    const mistaken = await report(await newMember(), await newMember({ gender: "man" }), { category: "scam_or_fraud", pictured: "self" });
    expect((await theCase(mistaken)).remove_by).toBeNull();
    expect((await reportsIn(mistaken))[0]!.pictured).toBeNull();
  });

  it("needs no account, and the reviewer says which picture it was", async () => {
    const picture = look();
    const [shown, somebodyElses] = [await newPhotograph(ben, picture), await newPhotograph(await newMember({ gender: "man" }))];
    const reference = await asSystem((tx) =>
      call<string>(tx, sql`app.receive_contact('Jo', ${seal("jo@example.test", "note", "contact")}, 'en', 'safety', 'A picture', 'Ben, 38, in London, has a picture of me',
        'intimate_image_abuse'::app.report_category, 'represented')`));
    const { case_id } = await asSystem((tx) => tx.selectFrom("support_tickets").select("case_id").where("reference", "=", reference).executeTakeFirstOrThrow());
    const caseId = case_id!;
    expect(hoursUntil((await theCase(caseId)).remove_by)).toBe(48);
    const reportId = (await reportsIn(caseId))[0]!.id;
    expect(await refusal(takeDown(reportId, { photograph: shown }))).toBe("not_found");
    await asStaff(colleague.moderator, (tx) => call(tx, sql`app.name_subject(${caseId}::uuid, ${ben}::uuid, 'The age and the city match')`));
    expect(await refusal(takeDown(reportId, { photograph: somebodyElses }))).toBe("not_found");
    expect(await takeDown(reportId, { photograph: shown })).toHaveLength(1);
    expect(await photo(shown)).toMatchObject({ status: "rejected" });
    expect((await reportsIn(caseId))[0]).toMatchObject({ photo_id: shown, evidence_media: expect.stringContaining("test/") });
    expect(await known(picture)).toBe(true);
  });
});

describe("taking an intimate picture down", () => {
  it("takes every copy with it, and keeps it from coming back", async () => {
    const picture = { content: randomUUID(), bits: drawn };
    const [cy, dee] = [await newMember({ gender: "man", photographs: 0 }), await newMember({ gender: "man", photographs: 0 })];
    const original = await newPhotograph(ben, picture);
    const same = await newPhotograph(cy, { content: picture.content });
    const resized = await newPhotograph(cy, { bits: nearly(6), position: 1, status: "pending" });
    const another = await newPhotograph(dee, { bits: nearly(7) });
    const conversation = await connect(ada, dee);
    await write(ada, conversation);
    const { message_id } = await write(dee, conversation, "", { kind: "image", bits: nearly(3) });

    const { caseId, reportId } = await ask(original);
    const down = await takeDown(reportId);
    expect(down[0]).toEqual({ owner_id: ben, conversation_id: null, message_id: null, decided: true });
    expect(down.slice(1)).toHaveLength(3);
    expect(down.slice(1)).toEqual(expect.arrayContaining([
      { owner_id: cy, conversation_id: null, message_id: null, decided: true },
      { owner_id: cy, conversation_id: null, message_id: null, decided: false },
      { owner_id: dee, conversation_id: conversation, message_id, decided: false },
    ]));
    for (const id of [original, same, resized]) expect((await photo(id))!.removed_at, id).not.toBeNull();
    expect(await photo(another)).toEqual({ status: "approved", removed_at: null });
    // Not even whoever put it up can still see it.
    expect(await asMember(ben, (tx) => tx.selectFrom("photos").select("id").where("id", "=", original).execute())).toEqual([]);
    expect(await asMember(cy, (tx) => tx.selectFrom("photos").select("id").execute())).toEqual([]);
    expect(await asMember(ada, (tx) => tx.selectFrom("messages").select("id").where("id", "=", message_id).execute())).toEqual([]);

    // Whoever asked is told, and the case knows how many there were.
    expect(await asMember(ada, (tx) => tx.selectFrom("notifications").select(["kind", "data"]).where("kind", "=", "safety").execute())).toEqual([{ kind: "safety", data: { outcome: "removed" } }]);
    expect(await history(caseId)).toEqual(expect.arrayContaining([{ kind: "copies", body: "3" }]));
    expect(await known({ content: randomUUID(), bits: nearly(4) })).toBe(true);
    expect(await known({ content: picture.content, bits: nearly(40) })).toBe(true);
    expect(await known({ content: randomUUID(), bits: nearly(7) })).toBe(false);
  });

  it("still finds the copies when its owner deleted it first", async () => {
    const picture = look();
    const [original, copy] = [await newPhotograph(ben, picture), await newPhotograph(await newMember({ gender: "man" }), picture)];
    const { caseId, reportId } = await ask(original);
    await asMember(ben, (tx) => call(tx, sql`app.remove_photo(${original}::uuid)`));
    expect(await takeDown(reportId)).toEqual([expect.objectContaining({ decided: true })]);
    expect((await photo(copy))!.removed_at).not.toBeNull();
    expect(await known(picture)).toBe(true);
    // Its owner isn’t told off for something they had already put right.
    expect(await asMember(ben, (tx) => tx.selectFrom("enforcement_actions").select("id").execute())).toEqual([]);
    expect(await history(caseId)).toEqual(expect.arrayContaining([{ kind: "copies", body: "1" }]));
  });

  it("still finds them after a picture that could be opened once has closed", async () => {
    const picture = look();
    const copy = await newPhotograph(await newMember({ gender: "man" }), picture);
    const conversation = await connect(ada, ben);
    await write(ada, conversation);
    const { message_id } = await write(ben, conversation, "", { kind: "image", once: true, ...picture });
    const caseId = await report(ada, ben, { category: "intimate_image_abuse", pictured: "self", source: "message", message: message_id });
    await asSystem((tx) => tx.updateTable("message_attachments").set({ revealed_at: ago(2), expires_at: ago(2) }).where("message_id", "=", message_id).execute());
    await retention();
    expect(await takeDown((await reportsIn(caseId))[0]!.id)).toHaveLength(2);
    expect((await photo(copy))!.removed_at).not.toBeNull();
  });

  it("only goes further than the one picture when a reviewer says so, if a bystander reported it", async () => {
    const picture = look();
    const [original, copy] = [await newPhotograph(ben, picture), await newPhotograph(await newMember({ gender: "man" }), picture)];
    const file = async () => (await reportsIn(await report(ada, ben, { category: "intimate_image_abuse", source: "photo", photo: original })))[0]!.id;
    expect(await takeDown(await file())).toHaveLength(1);
    expect(await photo(original)).toEqual({ status: "rejected", removed_at: null });
    expect(await photo(copy)).toMatchObject({ status: "approved" });
    expect(await known(picture)).toBe(false);
  });

  it("can be undone by an appeal, except for what its owner has deleted since", async () => {
    const [everywhere, once] = [look(), look()];
    const [hidden, declined] = [await newPhotograph(ben, everywhere), await newPhotograph(ben, { ...once, position: 1 })];
    await takeDown((await ask(hidden)).reportId);
    const caseId = await report(await newMember(), ben, { category: "intimate_image_abuse", source: "photo", photo: declined });
    await takeDown((await reportsIn(caseId))[0]!.id);
    await asMember(ben, (tx) => call(tx, sql`app.remove_photo(${declined}::uuid)`));
    const decisions = await asMember(ben, (tx) => tx.selectFrom("enforcement_actions").select("id").execute());
    expect(decisions).toHaveLength(2);
    for (const { id } of decisions) {
      await asMember(ben, (tx) => call(tx, sql`app.submit_appeal(${id}::uuid, 'It is a picture of me, on a beach.')`));
      const appeal = await asSystem((tx) => tx.selectFrom("appeals").select("id").where("action_id", "=", id).executeTakeFirstOrThrow());
      await asStaff(colleague.safety_lead, (tx) => call(tx, sql`app.decide_appeal(${appeal.id}::uuid, true, 'It is them, and it is fine.')`));
    }
    expect(await photo(hidden)).toEqual({ status: "approved", removed_at: null });
    expect(await known(everywhere)).toBe(false);
    expect((await photo(declined))!.removed_at).not.toBeNull();
  });

  it("deletes the file after a while, and keeps only what recognises it", async () => {
    const picture = look();
    const original = await newPhotograph(ben, picture);
    const { caseId, reportId } = await ask(original);
    await takeDown(reportId);
    await step(colleague.moderator, caseId, "close", "Taken down with its copies.");
    const age = (days: number) =>
      asSystem(async (tx) => {
        await tx.updateTable("reports").set({ removed_at: ago(days) }).where("id", "=", reportId).execute();
        await tx.updateTable("enforcement_actions").set({ created_at: ago(days) }).where("photo_id", "=", original).execute();
      });
    const evidence = async () => (await reportsIn(caseId))[0]!.evidence_media;
    await age(89);
    await retention();
    expect([await photo(original) !== undefined, await evidence() !== null]).toEqual([true, true]);
    await age(91);
    await retention();
    expect([await photo(original) !== undefined, await evidence() !== null]).toEqual([false, false]);
    expect(await known(picture)).toBe(true);
  });
});

describe("leaving a picture up", () => {
  it("needs a word to whoever asked, before the case can be closed", async () => {
    const { caseId, reportId } = await ask(await newPhotograph(ben));
    const close = (who: string) => step(who, caseId, "close", "It isn’t an intimate picture.");
    expect(await refusal(close(colleague.moderator))).toBe("case_needs_answer");
    await writeTo(colleague.moderator, reportId);
    expect(await refusal(close(colleague.moderator))).toBe("allowed");
  });

  it("is looked at again within a day, by somebody else, who has to answer as well", async () => {
    const { caseId, reportId } = await ask(await newPhotograph(ben));
    await writeTo(colleague.moderator, reportId);
    await step(colleague.moderator, caseId, "close", "It isn’t an intimate picture.");
    await asSystem((tx) => tx.updateTable("moderation_cases").set({ remove_by: ago(1) }).where("id", "=", caseId).execute());
    const { reference } = await theCase(caseId);
    await asMember(ada, (tx) => call(tx, sql`app.write_about_report(${reference}, 'Your report', 'It is. Please look at the second one.')`));
    const again = await theCase(caseId);
    expect(again).toMatchObject({ status: "open", closed_by: colleague.moderator });
    expect([hoursUntil(again.due_at), hoursUntil(again.remove_by)]).toEqual([24, 48]);
    expect(await refusal(takeDown(reportId))).toBe("allowed");
    // Any other report has the time it always had.
    const other = await report(ada, await newMember({ gender: "man" }), { category: "stolen_photographs" });
    await step(colleague.moderator, other, "close", "Nothing in the messages supports it.");
    const theirs = (await theCase(other)).reference;
    await asMember(ada, (tx) => call(tx, sql`app.write_about_report(${theirs}, 'Your report', 'Please look again.')`));
    expect(await theCase(other)).toMatchObject({ status: "open", remove_by: null });
    expect(hoursUntil((await theCase(other)).due_at)).toBe(48);
  });

  it("isn’t held up by somebody who has left", async () => {
    const { caseId } = await ask(await newPhotograph(ben));
    await asSystem((tx) => tx.deleteFrom("accounts").where("id", "=", ada).execute());
    expect(await refusal(step(colleague.moderator, caseId, "close", "They have closed their account."))).toBe("allowed");
  });
});

describe("the team", () => {
  const emails = async (caseId: string) =>
    (await asSystem((tx) => tx.selectFrom("email_outbox").select(["user_id", "payload"]).where("template", "=", "staff_emergency").execute()))
      .map(({ user_id, payload }) => ({ user_id, ...(payload as { path: string; variant?: string; by?: string }) }))
      .filter(({ path }) => path === `/admin/cases/${caseId}`);
  const settle = (caseId: string, change: { minutes?: number; hours?: number }) =>
    asSystem(async (tx) => {
      if (change.minutes) await tx.updateTable("case_events").set({ created_at: new Date(Date.now() - change.minutes * 6e4) }).where("case_id", "=", caseId).execute();
      if (change.hours) await tx.updateTable("moderation_cases").set({ remove_by: new Date(Date.now() + change.hours * 36e5) }).where("id", "=", caseId).execute();
    });

  it("hears about it at once, and again on the last day until it’s down", async () => {
    const { caseId, reportId } = await ask(await newPhotograph(ben));
    await alertAboutReport((await theCase(caseId)).reference);
    const first = await emails(caseId);
    expect(first.map(({ user_id }) => user_id).sort()).toEqual([colleague.owner, colleague.safety_lead, colleague.moderator].sort());
    expect(first.every(({ variant, by }) => variant === "removal" && by)).toBe(true);

    await settle(caseId, { minutes: 400 });
    await remindTeam();
    expect(await emails(caseId)).toHaveLength(3);
    await settle(caseId, { hours: 23 });
    await remindTeam();
    await remindTeam();
    expect(await emails(caseId)).toHaveLength(6);
    await settle(caseId, { minutes: 361 });
    await remindTeam();
    expect(await emails(caseId)).toHaveLength(9);
    await takeDown(reportId);
    await settle(caseId, { minutes: 361 });
    await remindTeam();
    expect(await emails(caseId)).toHaveLength(9);
  });

  it("isn’t woken by a report that has no such deadline", async () => {
    const caseId = await report(ada, ben, { category: "intimate_image_abuse" });
    await alertAboutReport((await theCase(caseId)).reference);
    expect(await emails(caseId)).toEqual([]);
  });
});

describe("a report to the authorities", () => {
  const tell = (who: string, caseId: string) => asStaff(who, (tx) => call(tx, sql`app.record_authority_report(${caseId}::uuid, 'nca', ' NCA-2026-0417 ')`));

  it("is recorded by whoever may suspend an account, with its reference", async () => {
    const caseId = await report(ada, ben, { category: "underage" });
    expect(await refusal(tell(colleague.moderator, caseId))).toBe("not_permitted");
    await tell(colleague.safety_lead, caseId);
    const kept = Math.round((new Date((await theCase(caseId)).keep_until!).getTime() - Date.now()) / 864e5);
    expect(kept).toBe(366);
    const read = (who: string) => asStaff(who, (tx) => tx.selectFrom("authority_reports").select(["authority", "reference", "made_by"]).where("case_id", "=", caseId).execute());
    expect(await read(colleague.moderator)).toEqual([{ authority: "nca", reference: "NCA-2026-0417", made_by: colleague.safety_lead }]);
    expect(await read(colleague.support)).toEqual([]);
    expect((await history(caseId)).at(-1)).toEqual({ kind: "told_authority", body: "nca:NCA-2026-0417" });
  });

  it("keeps everything about somebody for as long as the law says, and then lets go", async () => {
    const conversation = await connect(ada, ben);
    const old = await write(ben, conversation, "Long ago");
    const picture = await write(ada, conversation).then(() => write(ben, conversation, "", { kind: "image", once: true }));
    const photograph = await newPhotograph(ben);
    const caseId = await report(ada, ben, { category: "underage" });
    await tell(colleague.safety_lead, caseId);
    await step(colleague.safety_lead, caseId, "close", "Reported, and the account is closed.");
    await asMember(ben, (tx) => call(tx, sql`app.remove_photo(${photograph}::uuid)`));
    await asMember(ben, (tx) => call(tx, sql`app.end_match(${ada}::uuid)`));
    await asSystem(async (tx) => {
      await tx.updateTable("messages").set({ created_at: ago(5000) }).where("id", "=", old.message_id).execute();
      await tx.updateTable("message_attachments").set({ revealed_at: ago(9), expires_at: ago(9) }).where("message_id", "=", picture.message_id).execute();
      await sql`update app.matches set ended_at = ${ago(91)} where id = (select match_id from app.conversations where id = ${conversation}::uuid)`.execute(tx);
      await tx.insertInto("account_activity").values({ user_id: ben, kind: "signed_in", occurred_at: ago(181) }).execute();
      await tx.insertInto("verifications").values({ user_id: ben, status: "failed", provider: "simulated", provider_reference_hash: randomUUID(), started_at: ago(91) }).execute();
      await tx.updateTable("moderation_cases").set({ closed_at: ago(731) }).where("id", "=", caseId).execute();
      await tx.updateTable("accounts").set({ status: "deletion_scheduled", deletion_due_at: ago(1) }).where("id", "=", ben).execute();
    });
    const left = () =>
      asSystem(async (tx) => ({
        account: (await tx.selectFrom("accounts").select("id").where("id", "=", ben).execute()).length,
        messages: (await tx.selectFrom("messages").select("id").where("conversation_id", "=", conversation).execute()).length,
        pictures: (await tx.selectFrom("message_attachments").select("message_id").where("message_id", "=", picture.message_id).execute()).length,
        photographs: (await tx.selectFrom("photos").select("id").where("id", "=", photograph).execute()).length,
        activity: (await tx.selectFrom("account_activity").select("id").where("user_id", "=", ben).where("occurred_at", "<", ago(180)).execute()).length,
        checks: (await tx.selectFrom("verifications").select("id").where("user_id", "=", ben).where("status", "=", "failed").execute()).length,
        cases: (await tx.selectFrom("moderation_cases").select("id").where("id", "=", caseId).execute()).length,
        told: (await tx.selectFrom("authority_reports").select("id").where("reference", "=", "NCA-2026-0417").where("case_id", "is", null).execute()).length,
      }));
    const everything = { account: 1, messages: 3, pictures: 1, photographs: 1, activity: 1, checks: 1, cases: 1, told: 0 };
    await retention();
    expect(await left()).toEqual(everything);

    await asSystem((tx) => tx.updateTable("moderation_cases").set({ keep_until: ago(1) }).where("id", "=", caseId).execute());
    await retention();
    // Only the reference is left, which has to be kept for five years.
    expect(await left()).toEqual({ account: 0, messages: 0, pictures: 0, photographs: 0, activity: 0, checks: 0, cases: 0, told: 1 });
    await asSystem((tx) => tx.updateTable("authority_reports").set({ made_at: ago(1828) }).where("reference", "=", "NCA-2026-0417").execute());
    await retention();
    expect((await left()).told).toBe(0);
  });

  it("keeps their conversations when the other person leaves, sealed and without that person’s name", async () => {
    const cleo = await newMember({ gender: "woman" });
    const conversation = await connect(ada, ben);
    const unrelated = await connect(ada, await newMember({ gender: "man" }));
    await write(ada, unrelated, "Nothing to do with it");
    await write(ada, conversation, "How old are you?");
    await write(ben, conversation, "Old enough");
    const picture = await write(ben, conversation, "", { kind: "image" });
    const { storage_key: file } = await asSystem((tx) => tx.selectFrom("message_attachments").select("storage_key").where("message_id", "=", picture.message_id).executeTakeFirstOrThrow());
    for (const size of ["s", "m", "l"]) await mediaStore().put(`${file}/${size}.webp`, Buffer.from("a picture"));
    const stored = async () => Boolean(await mediaStore().get(`${file}/l.webp`));

    const caseId = await report(cleo, ben, { category: "underage" });
    await tell(colleague.safety_lead, caseId);
    await step(colleague.safety_lead, caseId, "close", "Reported, and the account is closed.");
    await asSystem((tx) => tx.updateTable("accounts").set({ status: "deletion_scheduled", deletion_due_at: ago(1) }).where("id", "=", ada).execute());
    await retention();
    await sweepDeletedMedia(1000);

    const kept = () => asSystem((tx) => tx.selectFrom("kept_conversations").selectAll().where("conversation_id", "in", [conversation, unrelated]).execute());
    const [only, ...others] = await kept();
    expect(others).toEqual([]);
    expect(only).toMatchObject({ conversation_id: conversation, user_id: ben, files: [file] });
    const lines = only!.messages as { from: string; kind: string; body_cipher: string | null; file: string | null }[];
    expect(lines.map((line) => [line.from, line.kind, line.file])).toEqual([["the other person", "text", null], ["them", "text", null], ["them", "image", file]]);
    expect(lines.slice(0, 2).map((line) => unseal(line.body_cipher!, "message", conversation))).toEqual(["How old are you?", "Old enough"]);
    expect(JSON.stringify(only)).not.toContain(ada);
    expect(await stored()).toBe(true);
    // Nobody can come across it: not the member it’s about, and not the owner.
    for (const read of [
      asMember(ben, (tx) => tx.selectFrom("kept_conversations").select("user_id").execute()),
      asStaff(colleague.owner, (tx) => tx.selectFrom("kept_conversations").select("user_id").execute()),
    ]) expect(await refusal(read)).toBe("no_privilege");

    await asSystem((tx) => tx.updateTable("moderation_cases").set({ keep_until: ago(1) }).where("id", "=", caseId).execute());
    expect((await retention()).kept_conversations).toBe(1);
    await sweepDeletedMedia(1000);
    expect([(await kept()).length, await stored()]).toEqual([0, false]);
  });
});
