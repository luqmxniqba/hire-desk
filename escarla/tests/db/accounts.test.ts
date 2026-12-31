import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { savePlace } from "@/features/profile/save";
import { asMember, asStaff, asSystem, call, rowsOf, sql, type Tx } from "@/server/db";
import { seal, unseal } from "@/server/crypto";
import { exportFor } from "@/server/export";
import { noteSubject } from "@/server/notes";
import { runJob } from "@/server/jobs";
import { sweepDeletedMedia } from "@/server/photos";
import { hitLimit } from "@/server/rate-limit";
import { mediaStore } from "@/server/storage";
import type { Viewer } from "@/server/viewer";
import { colleague, connect, decide, givePlan, like, newMember, newPhotograph, refusal, report, sample, signIns, standingOf, write } from "../support/people";

const day = 864e5;
const ago = (days: number) => new Date(Date.now() - days * day);
const birthday = (years: number, days = 0) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const retention = (dryRun = false) => asSystem((tx) => call<Record<string, number>>(tx, sql`app.run_retention(${dryRun})`));
const count = (table: string, where: ReturnType<typeof sql>) =>
  asSystem(async (tx) => Number((await sql<{ n: string }>`select count(*) as n from ${sql.table(`app.${table}`)} where ${where}`.execute(tx)).rows[0]!.n));

let ada: string;
let ben: string;
beforeEach(async () => {
  ada = await newMember({ name: "Ada", gender: "woman" });
  ben = await newMember({ name: "Ben", gender: "man" });
});

describe("joining", () => {
  it("is impossible under eighteen, whoever is asking the database", async () => {
    await expect(newMember({ born: birthday(18, 1) })).rejects.toThrow();
    expect(await standingOf(await newMember({ born: birthday(18) }))).toBe("active");
  });

  it("fixes a date of birth once it has been confirmed", async () => {
    const change = (id: string, born: string) => asSystem((tx) => tx.updateTable("member_private").set({ birth_date: born }).where("user_id", "=", id).execute());
    await expect(change(ada, "1990-01-01")).rejects.toThrow();
    await asSystem((tx) => tx.updateTable("member_private").set({ birth_date_confirmed_at: null }).where("user_id", "=", ada).execute());
    await change(ada, "1990-01-01");
    await expect(change(ada, birthday(17))).rejects.toThrow();
  });

  it("is possible only where the market is open, and the country follows from the place", async () => {
    const eve = await newMember({ onboarded: false, verified: false });
    await asSystem(async (tx) => {
      await tx.insertInto("profiles").values({ user_id: eve, display_name: "Eve" }).execute();
      await tx.insertInto("dating_preferences").values({ user_id: eve, seeking: ["man"], age_min: 25, age_max: 60 }).execute();
    });
    const live = (area_id: string, status: "onboarding" | "active" = "onboarding") =>
      asMember(eve, (tx) => savePlace(tx, { userId: eve, status } as Viewer, { area_id, distance_miles: 25, languages: ["en"] }));
    const standing = () => asSystem((tx) => tx.selectFrom("accounts").select(["country", "currency"]).where("id", "=", eve).executeTakeFirstOrThrow());
    await expect(live("madrid")).rejects.toMatchObject({ issues: [{ path: ["area_id"], message: "choose_one" }] });
    await expect(live("atlantis")).rejects.toMatchObject({ issues: [{ path: ["area_id"] }] });
    await live("london");
    expect(await standing()).toEqual({ country: "GB", currency: "GBP" });
    // Somebody who lives there already keeps their place when a market closes, and the currency they pay in.
    await asSystem((tx) => tx.updateTable("profiles").set({ area_id: "madrid" }).where("user_id", "=", eve).execute());
    await live("madrid", "active");
    expect(await standing()).toEqual({ country: "ES", currency: "GBP" });
  });

  it("needs every step and every consent, and welcomes somebody once", async () => {
    const eve = await newMember({ onboarded: false, verified: false });
    const finish = () => asMember(eve, (tx) => call(tx, sql`app.complete_onboarding()`));
    const missing = () => finish().then(() => "", (error: { detail?: string }) => error.detail);
    type Document = "terms" | "privacy" | "community" | "sensitive_data";
    const agree = (documents: Document[], granted = true) =>
      asSystem((tx) => tx.insertInto("consents").values(documents.map((document) => ({ user_id: eve, document, version: "draft-1", granted }))).execute());
    expect(await missing()).toBe("birth_date,profile,intentions,preferences,consents");
    await asSystem(async (tx) => {
      await tx.insertInto("member_private").values({ user_id: eve, birth_date: "1991-02-03" }).execute();
      await tx.insertInto("profiles").values({ user_id: eve, display_name: "Eve", gender: "woman", area_id: "london", intentions: ["companionship"] }).execute();
      await tx.insertInto("dating_preferences").values({ user_id: eve, seeking: ["man"], age_min: 25, age_max: 60 }).execute();
    });
    await agree(["terms", "privacy", "community"]);
    expect(await missing()).toBe("consents");
    await agree(["sensitive_data"]);
    await agree(["sensitive_data"], false);
    expect(await missing()).toBe("consents");
    expect(await standingOf(eve)).toBe("onboarding");
    await agree(["sensitive_data"]);
    await finish();
    await finish();
    expect(await standingOf(eve)).toBe("active");
    expect(await count("notifications", sql`user_id = ${eve}::uuid and kind = 'welcome'`)).toBe(1);
  });

  it("marks every account as fictional in the demonstration, and refuses fictional ones anywhere else", async () => {
    const undone = new Error("undone");
    const elsewhere = (run: (tx: Tx) => Promise<void>) =>
      asSystem(async (tx) => {
        await tx.updateTable("settings").set({ value: "false" }).where("key", "=", "demonstration_mode").execute();
        await run(tx);
        throw undone;
      });
    const id = randomUUID();
    await signIns(sql`insert into auth.users (id, email) values (${id}::uuid, ${`${id}@example.test`})`);
    await expect(elsewhere(async (tx) => {
      await tx.insertInto("accounts").values({ id, is_demo: true }).execute();
      // Whatever it was told, the account is as fictional as the place it was opened in.
      expect((await tx.selectFrom("accounts").select("is_demo").where("id", "=", id).executeTakeFirstOrThrow()).is_demo).toBe(false);
    })).rejects.toBe(undone);
    await expect(elsewhere(async (tx) => {
      await tx.updateTable("accounts").set({ is_demo: true }).where("id", "=", ada).execute();
    })).rejects.not.toBe(undone);
    expect(await count("accounts", sql`not is_demo`)).toBe(0);
  });
});

describe("a place", () => {
  it("is never given away by a distance", async () => {
    const shown = (area: string, precision: string) =>
      asSystem((tx) => call<number>(tx, sql`app.shown_distance_miles('london', ${area}, ${precision}::app.location_precision)`));
    // Somebody who shows only a region is as far away as the nearest part of it, wherever in it they are.
    const places = await asSystem((tx) => tx.selectFrom("areas").select(["id", "country", sql<string>`regions->>'en'`.as("region")]).execute());
    for (const precision of ["region", "country"] as const) {
      const distances = new Map<string, Set<number>>();
      for (const place of places) {
        const known = distances.get(place[precision]) ?? new Set();
        distances.set(place[precision], known.add(await shown(place.id, precision)));
      }
      expect([...distances.values()].filter((values) => values.size !== 1)).toEqual([]);
    }
    expect(await shown("brighton", "area")).toBeGreaterThan(40);
  });

  it("is found by its address only by somebody who may see it, or who has met them here", async () => {
    const address = (id: string) => asSystem(async (tx) => (await tx.selectFrom("profiles").select("public_id").where("user_id", "=", id).executeTakeFirstOrThrow()).public_id);
    const find = async (from: string, who: string) => {
      const publicId = await address(who);
      return asMember(from, (tx) => call<string | null>(tx, sql`app.find_member(${publicId})`));
    };
    expect(await find(ada, ben)).toBe(ben);
    expect(await find(ada, ada)).toBeNull();
    await asMember(ben, (tx) => call(tx, sql`app.block_member(${ada}::uuid)`));
    expect(await find(ada, ben)).toBeNull();
    // Whoever blocked somebody can still find them, to undo it or to report them.
    expect(await find(ben, ada)).toBe(ada);
  });
});

describe("a copy of one’s own information", () => {
  const copy = async (id: string) => JSON.parse(JSON.stringify(await exportFor({ userId: id, email: "ada@example.test" } as Viewer)));

  it("has everything the member gave and wrote, in plain text", async () => {
    await givePlan(ada, "elite");
    const conversation = await connect(ada, ben);
    await write(ada, conversation, "Shall we say Thursday?");
    await write(ben, conversation, "Thursday it is.");
    await asMember(ada, (tx) =>
      tx.insertInto("private_notes").values({ user_id: ada, target_id: ben, body_cipher: seal("Loves opera", "note", noteSubject(ada, ben)) }).execute());
    await asMember(ada, (tx) => call(tx, sql`app.open_ticket('membership', 'A question', 'What does Elite add?')`));
    const data = await copy(ada);
    expect(data).toMatchObject({
      account: { email: "ada@example.test", status: "active", birth_date: "1988-05-14" },
      profile: { name: "Ada", area: "london" },
      connections: [{ with: "Ben", messages: [{ from: "you", text: "Shall we say Thursday?" }, { from: "Ben", text: "Thursday it is." }] }],
      private_notes: [{ about: "Ben", note: "Loves opera" }],
      membership: [{ plan_slug: "elite", status: "active" }],
      support: [{ subject: "A question", messages: [{ body: "What does Elite add?" }] }],
    });
    expect(data.photographs).toHaveLength(1);
    expect(await count("data_requests", sql`user_id = ${ada}::uuid and kind = 'export'`)).toBe(1);
  });

  it("does not tell them who likes them, who reported them, what colleagues wrote, or anybody’s address", async () => {
    const eve = await newMember({ name: "Evelyn", gender: "man" });
    await like(eve, ada, null);
    const caseId = await report(ben, ada, { details: "Ben’s account of it" });
    await decide(ada, { kind: "warning", caseId });
    const data = await copy(ada);
    const text = JSON.stringify(data);
    expect(data.likes.received).toBe(1);
    for (const secret of ["Evelyn", "Ben", "A reason for colleagues", "@example.test\",\"status\":\"x", "$v1"]) expect(text).not.toContain(secret);
    expect(text).not.toMatch(/"(id|user_id|storage_key|body_cipher|created_by)"/);
    expect(data.decisions_about_you).toMatchObject([{ kind: "warning", member_message: "What they will read" }]);
  });

  it("keeps what somebody else wrote out of it once that connection has ended", async () => {
    const conversation = await connect(ada, ben);
    await write(ada, conversation, "Mine to keep");
    await write(ben, conversation, "Theirs to take away");
    await asMember(ben, (tx) => call(tx, sql`app.end_match(${ada}::uuid)`));
    const text = JSON.stringify(await copy(ada));
    expect(text).toContain("Mine to keep");
    expect(text).not.toContain("Theirs to take away");
  });
});

describe("leaving", () => {
  /** Every table and column that mentions somebody, wherever it is. */
  const traces = (id: string) =>
    asSystem(async (tx) => {
      const { rows: columns } = await sql<{ place: string; name: string }>`
        select format('%I.%I', c.table_schema, c.table_name) as place, c.column_name as name from information_schema.columns c
        join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
        where c.table_schema = 'app' and (c.data_type in ('uuid', 'text', 'jsonb', 'ARRAY'))`.execute(tx);
      const found: string[] = [];
      for (const { place, name } of columns) {
        const { rows } = await sql<{ n: string }>`select count(*) as n from ${sql.raw(place)} where ${sql.ref(name)}::text like ${`%${id}%`}`.execute(tx);
        if (Number(rows[0]!.n) > 0) found.push(`${place}.${name}`);
      }
      return found.sort();
    });

  it("removes every trace, except a random identifier in a log that cannot be altered", async () => {
    await givePlan(ada, "elite");
    await asSystem(async (tx) => {
      const { id } = await tx.selectFrom("subscriptions").select("id").where("user_id", "=", ada).executeTakeFirstOrThrow();
      await tx.insertInto("payments").values({
        user_id: ada, subscription_id: id, plan_slug: "elite", billing_interval: "month", currency: "GBP", amount_minor: 7999, status: "succeeded",
        provider: "simulated", provider_reference: `kept-${ada.slice(0, 8)}`, period_start: ago(1), period_end: ago(-29),
      }).execute();
    });
    const conversation = await connect(ada, ben);
    const theirs = await write(ada, conversation, "Hello Ben");
    await report(ben, ada, { source: "message", message: theirs.message_id });
    await report(ada, await newMember({ gender: "man" }));
    await decide(ada, { kind: "warning" });
    await asMember(ada, (tx) => call(tx, sql`app.open_ticket('account', 'Leaving', 'How do I leave?')`));
    await asMember(ada, (tx) => call(tx, sql`app.touch_activity()`));
    const { storage_key: key } = await asSystem((tx) => tx.selectFrom("photos").select("storage_key").where("user_id", "=", ada).executeTakeFirstOrThrow());
    expect((await traces(ada)).length).toBeGreaterThan(20);

    await asSystem((tx) => call(tx, sql`app.purge_account(${ada}::uuid)`));

    expect(await traces(ada)).toEqual(["app.audit_log.actor_id", "app.audit_log.target_id"]);
    expect(await count("payments", sql`provider_reference = ${`kept-${ada.slice(0, 8)}`} and user_id is null`)).toBe(1);
    expect(await count("media_deletions", sql`storage_key = ${key}`)).toBe(1);
    expect(await signIns(sql`select id from auth.users where id = ${ada}::uuid`)).toEqual([]);
    // The other person simply no longer has the conversation.
    expect(await asMember(ben, (tx) => tx.selectFrom("messages").select("id").execute())).toEqual([]);
  });
});

describe("keeping things no longer than promised", () => {
  /** One record of each kind, a day either side of its limit. */
  async function fill() {
    const left = await newMember({ name: "Left", gender: "man" });
    await givePlan(ada, "premium");
    const joining = { late: await newMember({ onboarded: false, verified: false }), new: await newMember({ onboarded: false, verified: false }) };
    const unconfirmed = { late: randomUUID(), new: randomUUID() };
    const conversation = await connect(ada, ben);
    const picture = await write(ada, conversation, "", { kind: "text" });
    await write(ben, conversation, "A reply");
    const once = await write(ada, conversation, "", { kind: "image", once: true });
    const old = await write(ben, conversation, "Long ago");
    const ended = await connect(ada, left);
    await asMember(ada, (tx) => call(tx, sql`app.end_match(${left}::uuid)`));
    const closed = await report(ben, left);
    const [resolved, waiting] = [
      await asMember(ada, (tx) => call<string>(tx, sql`app.open_ticket('other', 'Old', 'Answered long ago')`)),
      await asMember(ada, (tx) => call<string>(tx, sql`app.open_ticket('other', 'Old', 'Never answered')`)),
    ];
    await signIns(sql`insert into auth.users (id, email, created_at) values (${unconfirmed.late}::uuid, ${`${unconfirmed.late}@example.test`}, ${ago(61)}),
      (${unconfirmed.new}::uuid, ${`${unconfirmed.new}@example.test`}, ${ago(59)})`);
    await asSystem(async (tx) => {
      await tx.updateTable("accounts").set({ created_at: ago(61) }).where("id", "=", joining.late).execute();
      await tx.updateTable("accounts").set({ created_at: ago(59) }).where("id", "=", joining.new).execute();
      await sql`update app.matches set ended_at = ${ago(91)} where status = 'ended' and id = (select match_id from app.conversations where id = ${ended}::uuid)`.execute(tx);
      // Of two choices about a shared conversation, the shorter one counts.
      await tx.updateTable("privacy_settings").set({ message_retention_days: 30 }).where("user_id", "=", ada).execute();
      await tx.updateTable("messages").set({ created_at: ago(31) }).where("id", "=", old.message_id).execute();
      await tx.updateTable("messages").set({ created_at: ago(29) }).where("id", "=", picture.message_id).execute();
      await tx.updateTable("message_attachments").set({ revealed_at: ago(1.1), expires_at: ago(1.1) }).where("message_id", "=", once.message_id).execute();
      await tx.insertInto("account_activity").values([181, 179].map((days) => ({ user_id: ada, kind: "signed_in", occurred_at: ago(days) }))).execute();
      await tx.insertInto("notifications").values([91, 89].map((days) => ({ user_id: ada, kind: "welcome" as const, created_at: ago(days) }))).execute();
      await tx.insertInto("active_days").values([402, 398].map((days) => ({ user_id: ada, day: ago(days).toISOString().slice(0, 10) }))).execute();
      await tx.insertInto("email_outbox").values([91, 89].map((days) => ({ user_id: ada, template: "new_like", status: "sent", created_at: ago(days) }))).execute();
      await tx.insertInto("verifications").values([91, 89].map((days) => ({ user_id: joining.new, status: "failed" as const, provider: "simulated", provider_reference_hash: randomUUID(), started_at: ago(days) }))).execute();
      await tx.insertInto("authority_reports").values([1828, 1826].map((days) => ({ case_reference: "EC-1", authority: "police", reference: `CAD ${days}`, made_by: colleague.owner, made_at: ago(days) }))).execute();
      await tx.insertInto("removed_pictures").values([1828, 1826].map((days) => ({ content_hash: randomUUID(), created_at: ago(days) }))).execute();
      await tx.insertInto("reports").values([91, 89].map((days) => ({ category: "intimate_image_abuse" as const, status: "resolved" as const, evidence_media: `test/${randomUUID()}`, removed_at: ago(days) }))).execute();
      await tx.updateTable("moderation_cases").set({ status: "closed", closed_at: ago(731) }).where("id", "=", closed).execute();
      await tx.updateTable("support_tickets").set({ status: "resolved", resolved_at: ago(731), created_at: ago(740) }).where("id", "=", resolved).execute();
      await tx.updateTable("support_tickets").set({ created_at: ago(740) }).where("id", "=", waiting).execute();
    });
    return { joining, unconfirmed, once: once.message_id, old: old.message_id, recent: picture.message_id, closed, resolved, waiting };
  }

  it("counts first without touching anything, then removes exactly that", async () => {
    await retention();
    const made = await fill();
    const expected = {
      accounts_erased: 0, abandoned_registrations: 2, ended_conversations: 1, expired_messages: 1, opened_pictures: 1, account_activity: 1, notifications: 1,
      unsuccessful_verifications: 1, closed_reports: 1, support_requests: 1, active_days: 1, email_outbox: 1, payment_records: 0, audit_log: 0,
      authority_reports: 1, removed_pictures: 1, taken_down: 1, kept_conversations: 0,
    };
    expect(await retention(true)).toEqual(expected);
    expect(await count("messages", sql`id = ${made.old}::uuid`)).toBe(1);
    expect(await retention()).toEqual(expected);
    expect(await retention(true)).toEqual(Object.fromEntries(Object.keys(expected).map((key) => [key, 0])));

    expect(await count("messages", sql`id in (${made.old}::uuid, ${made.recent}::uuid)`)).toBe(1);
    expect(await count("message_attachments", sql`message_id = ${made.once}::uuid`)).toBe(0);
    expect(await standingOf(made.joining.late)).toBeUndefined();
    expect(await standingOf(made.joining.new)).toBe("onboarding");
    expect(await count("moderation_cases", sql`id = ${made.closed}::uuid`)).toBe(0);
    expect(await count("support_tickets", sql`id in (${made.resolved}::uuid, ${made.waiting}::uuid)`)).toBe(1);
    const addresses = await signIns(sql`select id from auth.users where id in (${made.unconfirmed.late}::uuid, ${made.unconfirmed.new}::uuid)`);
    expect(addresses).toEqual([{ id: made.unconfirmed.new }]);
    // Colleagues never finish joining, and are not mistaken for people who gave up.
    expect(await standingOf(colleague.analyst)).toBe("onboarding");
  });

  it("follows a period the owner has changed, for a reason, and nobody else can change it", async () => {
    await retention();
    await asSystem((tx) => tx.insertInto("account_activity").values({ user_id: ada, kind: "signed_in", occurred_at: ago(100) }).execute());
    expect((await retention(true)).account_activity).toBe(0);
    const set = (who: string, days: number, why = "Shorter is better") => asStaff(who, (tx) => call(tx, sql`app.set_retention('account_activity', ${days}, ${why})`));
    expect(await refusal(set(colleague.safety_lead, 90))).toBe("not_permitted");
    expect(await refusal(set(colleague.owner, 90, ""))).toBe("reason_required");
    await set(colleague.owner, 90);
    expect((await retention(true)).account_activity).toBeGreaterThan(0);
    await set(colleague.owner, 180);
  });

  it("shortens the audit log only from its beginning, so that what is left can still be checked", async () => {
    const set = (days: number) => asStaff(colleague.owner, (tx) => call(tx, sql`app.set_retention('audit_log', ${days}, 'Shorter is better')`));
    // Two people at work at once can finish in a different order than they began in. This is an extreme case of it.
    await asSystem((tx) => tx.insertInto("audit_log").values({ actor_kind: "system", action: "test.entry", reason: "Out of step", occurred_at: ago(40) }).execute());
    await set(30);
    const old = await count("audit_log", sql`occurred_at < ${ago(30)}`);
    expect(old).toBeGreaterThan(1);
    expect((await retention()).audit_log).toBe(old - 1);
    expect(await count("audit_log", sql`reason = 'Out of step'`)).toBe(1);
    const [chain] = await asStaff(colleague.owner, (tx) => rowsOf<{ first_broken: number | null }>(tx, sql`app.verify_audit_chain()`));
    expect(chain!.first_broken).toBeNull();
    await set(2190);
  });

  it("is never shorter than the law allows, whoever asks", async () => {
    const floors = await asSystem((tx) => tx.selectFrom("retention_policies").select(["key", "least_days"]).where("least_days", "is not", null).orderBy("key").execute());
    expect(floors).toEqual([
      { key: "authority_hold", least_days: 366 },
      { key: "authority_reports", least_days: 1827 },
      { key: "payment_records", least_days: 2557 },
    ]);
    const set = (key: string, days: number) => asStaff(colleague.owner, (tx) => call(tx, sql`app.set_retention(${key}, ${days}, 'As the accountant advised')`));
    for (const { key, least_days } of floors) {
      expect(await refusal(set(key, least_days! - 1))).toBe("retention_too_short");
      await set(key, least_days!);
    }
  });
});

describe("files", () => {
  it("go when the photograph goes, except while it is evidence", async () => {
    const put = async (key: string) => {
      for (const size of ["s", "m", "l"]) await mediaStore().put(`${key}/${size}.webp`, Buffer.from("a picture"));
      return key;
    };
    const stored = async (key: string) => (await Promise.all(["s", "m", "l"].map((size) => mediaStore().get(`${key}/${size}.webp`)))).filter(Boolean).length;
    const [plain, reported] = [await put(`test/${randomUUID()}`), await put(`test/${randomUUID()}`)];
    const caseId = await report(ada, ben);
    await asSystem(async (tx) => {
      await tx.updateTable("reports").set({ evidence_media: reported }).where("case_id", "=", caseId).execute();
      await tx.insertInto("media_deletions").values([{ storage_key: plain }, { storage_key: reported }]).onConflict((c) => c.doNothing()).execute();
    });
    await sweepDeletedMedia(1000);
    expect([await stored(plain), await stored(reported)]).toEqual([0, 3]);
    await asSystem((tx) => tx.deleteFrom("reports").where("case_id", "=", caseId).execute());
    await sweepDeletedMedia(1000);
    expect(await stored(reported)).toBe(0);
  });
});

describe("writing in without an account", () => {
  const contact = (category: string | null, topic = "other") =>
    asSystem((tx) => call<string>(tx, sql`app.receive_contact('Jo', ${seal("jo@example.test", "note", "contact")}, 'en', ${topic}, 'Hello', 'What I wanted to say', ${category}::app.report_category)`));

  it("becomes a support request, with the address sealed", async () => {
    const reference = await contact(null);
    const ticket = await asStaff(colleague.support, (tx) =>
      tx.selectFrom("support_tickets").select(["id", "priority", "contact_name", "contact_cipher", "case_id"]).where("reference", "=", reference).executeTakeFirstOrThrow());
    expect(ticket).toMatchObject({ priority: "routine", contact_name: "Jo", case_id: null });
    expect(ticket.contact_cipher).not.toContain("jo@");
    expect(unseal(ticket.contact_cipher!, "note", "contact")).toBe("jo@example.test");
  });

  it("opens a safety case when it is a report, with the same deadlines as a member’s", async () => {
    const reference = await contact("underage", "safety");
    const item = await asSystem((tx) =>
      tx.selectFrom("support_tickets as t").innerJoin("moderation_cases as c", "c.id", "t.case_id").select(["c.priority", "c.status", "c.subject_id", "t.priority as asked"])
        .where("t.reference", "=", reference).executeTakeFirstOrThrow());
    expect(item).toEqual({ priority: "emergency", status: "open", subject_id: null, asked: "emergency" });
  });
});

describe("a support request", () => {
  it("is private to whoever opened it, and writing again reopens it", async () => {
    const ticket = await asMember(ada, (tx) => call<string>(tx, sql`app.open_ticket('account', 'A question', 'Something')`));
    const add = (who: string) => asMember(who, (tx) => call(tx, sql`app.add_to_ticket(${ticket}::uuid, 'One more thing')`));
    expect(await refusal(add(ben))).toBe("not_found");
    expect(await asMember(ben, (tx) => tx.selectFrom("support_tickets").select("id").execute())).toEqual([]);
    const reply = (who: string) => asStaff(who, (tx) => call<string>(tx, sql`app.reply_to_ticket(${ticket}::uuid, 'Here is the answer', true)`));
    expect(await refusal(reply(colleague.finance))).toBe("not_permitted");
    expect(await reply(colleague.support)).toBe(ada);
    const state = () => asMember(ada, async (tx) => (await tx.selectFrom("support_tickets").select("status").where("id", "=", ticket).executeTakeFirstOrThrow()).status);
    expect(await state()).toBe("resolved");
    await add(ada);
    expect(await state()).toBe("open");
    // A member never learns which colleague wrote.
    expect(await refusal(asMember(ada, (tx) => tx.selectFrom("support_messages").select("author_id").execute()))).toBe("no_privilege");
  });
});

describe("limits", () => {
  it("hold when requests arrive together, separately for each person, without writing down who", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => hitLimit("contact", "203.0.113.9")));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
    expect(results.find((result) => !result.allowed)!.retry_after_seconds).toBeGreaterThan(0);
    expect((await hitLimit("contact", "203.0.113.10")).allowed).toBe(true);
    expect(await count("rate_limits", sql`bucket like '%203.0.113%'`)).toBe(0);
  });
});

describe("looking somebody up", () => {
  const find = (who: string, email: string) => asStaff(who, (tx) => call<string | null>(tx, sql`app.find_account(${email})`));

  it("needs the right role, and is recorded even when nobody is found", async () => {
    const { email } = (await signIns<{ email: string }>(sql`select email from auth.users where id = ${ada}::uuid`))[0]!;
    expect(await refusal(find(colleague.finance, email))).toBe("not_permitted");
    expect(await find(colleague.support, ` ${email.toUpperCase()} `)).toBe(ada);
    const before = await count("audit_log", sql`action = 'member.looked_up'`);
    expect(await find(colleague.support, "nobody@example.test")).toBeNull();
    expect(await count("audit_log", sql`action = 'member.looked_up'`)).toBe(before + 1);
    expect(await count("audit_log", sql`metadata::text like '%nobody@%' or reason like '%nobody@%'`)).toBe(0);
  });

  it("in photographs needs a reason, which is kept", async () => {
    const photo = await newPhotograph(ada, { position: 1, status: "pending" });
    const open = (who: string, why: string) => asStaff(who, (tx) => rowsOf<{ storage_key: string }>(tx, sql`app.open_photographs(array[${photo}]::uuid[], ${why})`));
    expect(await refusal(open(colleague.support, "Curious about this one"))).toBe("not_permitted");
    expect(await refusal(open(colleague.moderator, ""))).toBe("reason_required");
    expect(await open(colleague.moderator, "Checking a new photograph")).toHaveLength(1);
    expect(await count("audit_log", sql`action = 'photo.opened' and target_id = ${photo} and reason = 'Checking a new photograph'`)).toBe(1);
  });
});

describe("scheduled work", () => {
  it("runs every job, records how it went, and never two of the same at once", async () => {
    for (const job of ["email", "memberships", "suspensions", "reminders", "retention", "figures"] as const) {
      expect(await runJob(job)).toMatchObject({ job, ok: true });
    }
    expect(await count("job_runs", sql`finished_at is null or not ok`)).toBe(0);
    await asSystem((tx) => tx.insertInto("job_runs").values({ job: "email" }).execute());
    expect((await runJob("email")).detail).toBe("Already running");
    // One that was cut off does not hold up the rest for ever.
    await asSystem((tx) => tx.updateTable("job_runs").set({ started_at: new Date(Date.now() - 16 * 60_000) }).where("finished_at", "is", null).execute());
    expect((await runJob("email")).detail).not.toBe("Already running");
  });

  it("says when a job has failed, without giving away why", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await asSystem((tx) => sql`alter table app.rate_limits rename to rate_limits_away`.execute(tx)).catch(() => undefined);
    const renamed = await asSystem(async (tx) => (await sql<{ gone: boolean }>`select to_regclass('app.rate_limits') is null as gone`.execute(tx)).rows[0]!.gone);
    if (renamed) {
      const result = await runJob("retention");
      expect(result.ok).toBe(false);
      expect(result.detail).toMatch(/^Failed\. Look for [0-9a-f]{8} in the server log\.$/);
      await asSystem((tx) => sql`alter table app.rate_limits_away rename to rate_limits`.execute(tx));
    }
    quiet.mockRestore();
  });

  it("counts a month as it really was", async () => {
    const month = "2020-03-01";
    const before = (date: string) => new Date(`${date}T12:00:00Z`);
    await asSystem(async (tx) => {
      // Ada joined in February and came back in March. Ben joined in February and did not.
      await tx.updateTable("accounts").set({ onboarded_at: before("2020-02-10") }).where("id", "in", [ada, ben]).execute();
      await tx.insertInto("active_days").values([{ user_id: ada, day: "2020-03-20" }, { user_id: ben, day: "2020-02-12" }]).execute();
      await tx.insertInto("moderation_cases").values([
        { category: "harassment", opened_at: before("2020-03-05"), first_response_at: before("2020-03-06"), closed_at: before("2020-03-07"), due_at: before("2020-03-08"), status: "closed" },
        { category: "harassment", opened_at: before("2020-03-05"), first_response_at: before("2020-03-09"), due_at: before("2020-03-08"), status: "in_review" },
      ]).execute();
      await call(tx, sql`app.capture_month(${month}::date)`);
      await call(tx, sql`app.capture_metrics('2020-03-20'::date)`);
    });
    const [row] = await asSystem((tx) => tx.selectFrom("metrics_monthly").selectAll().where("month", "=", sql<string>`${month}::date`).execute());
    expect(row).toMatchObject({ onboarded_members: 0, cases_opened: 2, cases_closed: 1 });
    // Shares, not numbers: one of the two who joined came back, and one of the two cases was answered in time.
    expect(Number(row!.retained_after_30_days)).toBe(0.5);
    expect(Number(row!.first_response_on_time)).toBe(0.5);
    expect(Number(row!.resolution_minutes)).toBe(2880);
    const [daily] = await asSystem((tx) => tx.selectFrom("metrics_daily").selectAll().where("day", "=", sql<string>`'2020-03-20'::date`).execute());
    expect(daily).toMatchObject({ daily_active: 1, monthly_active: 1 });
    await asSystem((tx) => sql`delete from app.metrics_monthly where month = ${month}::date`.execute(tx));
  });
});

it("sample people are all fictional, and none of the addresses could belong to anybody", async () => {
  const others = sql`select u.email from auth.users u join app.accounts a on a.id = u.id where a.is_demo and u.email not like '%.example' and u.email not like '%@example.test'`;
  expect(await signIns(others)).toEqual([]);
  expect(await standingOf(sample("jordan"))).toBe("restricted");
});
