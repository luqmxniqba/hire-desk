import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import type { Locale } from "@/i18n/config";
import { asMember, asStaff, asSystem, call, database, rowsOf, sql, type Tx } from "@/server/db";
import { addPhoto } from "@/server/photos";
import { openCase } from "@/server/safety/cases";
import { beginVerification } from "@/server/verification";
import type { Viewer } from "@/server/viewer";
import { colleague, connect, like, newMember, refusal, report, standingOf, write } from "../support/people";

/**
 * What happens when two people, or two tabs, do something at the same moment: the first has done its
 * part but isn't finished when the second begins. Run these against a PostgreSQL server
 * (TEST_DATABASE_URL) to see it really happen. The embedded database has one connection, so there the
 * second simply waits its turn.
 */
async function together<A, B>(first: (hold: () => Promise<void>) => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  let begun = () => {};
  const underWay = new Promise<void>((resolve) => { begun = resolve; });
  const one = first(async () => {
    begun();
    await pause(250);
  });
  await Promise.race([underWay, one]);
  return Promise.all([one, second()]);
}

const between = (one: string, other: string) =>
  asSystem(async (tx) => ({
    connected: (await tx.selectFrom("matches").select("id").where("user_a", "in", [one, other]).where("user_b", "in", [one, other]).where("status", "=", "active").execute()).length,
    likes: (await tx.selectFrom("likes").select("from_user").where("from_user", "in", [one, other]).execute()).length,
    notices: (await tx.selectFrom("notifications").select("id").where("user_id", "in", [one, other]).where("kind", "in", ["like", "match", "message"]).execute()).length,
  }));
const block = (from: string, whom: string) => asMember(from, (tx) => call(tx, sql`app.block_member(${whom}::uuid)`));
const casesAbout = (id: string) => asSystem((tx) => tx.selectFrom("moderation_cases").select(["id", "priority"]).where("subject_id", "=", id).execute());

let ada: string;
let ben: string;
beforeEach(async () => {
  ada = await newMember({ name: "Ada", gender: "woman" });
  ben = await newMember({ name: "Ben", gender: "man" });
});

describe("the audit log", () => {
  const enter = (tx: Tx, reason: string) => call(tx, sql`app.write_audit('test.entry', null, null, ${reason})`);
  const check = () => asStaff(colleague.owner, async (tx) => (await rowsOf<{ checked: number; first_broken: number | null }>(tx, sql`app.verify_audit_chain()`))[0]!);
  const places = () => asSystem((tx) => tx.selectFrom("audit_log").select("position").orderBy("position").execute());

  it("puts entries from the same moment one after the other", async () => {
    await together(
      (hold) => asStaff(colleague.owner, async (tx) => {
        await enter(tx, "Begun first");
        await hold();
        await enter(tx, "Finished last");
      }),
      () => asStaff(colleague.moderator, (tx) => enter(tx, "Begun and finished meanwhile")),
    );
    await Promise.all(Array.from({ length: 30 }, (_, n) => asStaff(colleague.owner, (tx) => enter(tx, `One of many: ${n}`))));
    expect((await check()).first_broken).toBeNull();
    const taken = (await places()).map(({ position }) => position);
    expect(taken).toEqual(taken.map((_, n) => Number(taken[0]) + n));
  });

  it("doesn't mind in which order their numbers were given out", async () => {
    const root = await database();
    await root.transaction().execute(async (tx) => {
      for (const id of [9_000_002, 9_000_001]) {
        await sql`insert into app.audit_log (id, actor_kind, action) overriding system value values (${id}, 'system', 'test.entry')`.execute(tx);
      }
    });
    expect((await check()).first_broken).toBeNull();
  });

  it("never makes two colleagues wait for each other", async () => {
    const warn = (tx: Tx) => call(tx, sql`app.enforce(${ben}::uuid, 'warning', 'harassment', 'What they will read', 'A reason for colleagues')`);
    await together(
      (hold) => asStaff(colleague.safety_lead, async (tx) => {
        await enter(tx, "Written before the decision");
        await hold();
        await warn(tx);
      }),
      () => asStaff(colleague.moderator, warn),
    );
    const decisions = await asSystem((tx) => tx.selectFrom("enforcement_actions").select("id").where("user_id", "=", ben).execute());
    expect(decisions).toHaveLength(2);
    expect((await check()).first_broken).toBeNull();
  });
});

describe("a block", () => {
  it("ends a connection made while it was being made", async () => {
    await like(ada, ben);
    await together(
      (hold) => asMember(ben, async (tx) => {
        await call(tx, sql`(select matched from app.send_like(${ada}::uuid))`);
        await hold();
      }),
      () => block(ada, ben),
    );
    expect(await between(ada, ben)).toEqual({ connected: 0, likes: 0, notices: 0 });
  });

  it("leaves no notice of a message sent while it was being made", async () => {
    const conversation = await connect(ada, ben);
    await together(
      (hold) => asMember(ben, async (tx) => {
        await call(tx, sql`(select message_id from app.send_message(${conversation}::uuid, ${randomUUID()}::uuid, 'text', 'sealed'))`);
        await hold();
      }),
      () => block(ada, ben),
    );
    expect(await between(ada, ben)).toEqual({ connected: 0, likes: 0, notices: 0 });
  });

  it("stops whatever comes after it, before it has finished", async () => {
    const conversation = await connect(ada, ben);
    const held = await write(ben, conversation, "Send me money", { state: "held" });
    const [, answers] = await together(
      (hold) => asMember(ada, async (tx) => {
        await call(tx, sql`app.block_member(${ben}::uuid)`);
        await hold();
      }),
      () => Promise.all([
        refusal(write(ben, conversation, "One more thing")),
        refusal(like(ben, ada)),
        refusal(asStaff(colleague.moderator, (tx) => call(tx, sql`app.release_message(${held.message_id}::uuid, true, 'A joke between friends')`))),
      ]),
    );
    expect(answers).toEqual(["conversation_closed", "member_unavailable", "conversation_closed"]);
    expect(await between(ada, ben)).toEqual({ connected: 0, likes: 0, notices: 0 });
  });
});

describe("twice at once", () => {
  it("a message sent from the same device arrives once", async () => {
    const conversation = await connect(ada, ben);
    const client = randomUUID();
    const [one, again] = await together(
      (hold) => asMember(ada, async (tx) => {
        const id = await call<string>(tx, sql`(select message_id from app.send_message(${conversation}::uuid, ${client}::uuid, 'text', 'sealed'))`);
        await hold();
        return id;
      }),
      () => write(ada, conversation, "Once", { client }),
    );
    expect(again.message_id).toBe(one);
  });

  it("the last like of the day is still the last", async () => {
    const people = await Promise.all(Array.from({ length: 11 }, () => newMember({ gender: "man" })));
    for (const other of people.slice(0, 9)) await like(ada, other);
    const [, answer] = await together(
      (hold) => asMember(ada, async (tx) => {
        await call(tx, sql`(select matched from app.send_like(${people[9]!}::uuid))`);
        await hold();
      }),
      () => refusal(like(ada, people[10]!)),
    );
    expect(answer).toBe("like_limit");
  });

  it("an identity check begun in several tabs is one check", async () => {
    const cal = await newMember({ verified: false });
    const viewer = { userId: cal, verified: false, status: "active", locale: "en" as Locale } as Viewer;
    await Promise.all(Array.from({ length: 5 }, () => beginVerification(viewer)));
    const begun = await asSystem((tx) => tx.selectFrom("verifications").select("status").where("user_id", "=", cal).execute());
    expect(begun).toEqual([{ status: "started" }]);
  });
});

describe("two owners", () => {
  it("can't remove each other, so somebody is always left", async () => {
    const access = (tx: Tx, whom: string, active: boolean) => call(tx, sql`app.set_staff(${whom}::uuid, 'owner', 'An owner', ${active}, 'Decided by the owners')`);
    for (const owner of [ada, ben]) await asStaff(colleague.owner, (tx) => access(tx, owner, true));
    const [, answer] = await together(
      (hold) => asStaff(ada, async (tx) => {
        await access(tx, ben, false);
        await hold();
      }),
      () => refusal(asStaff(ben, (tx) => access(tx, ada, false))),
    );
    expect(answer).toBe("not_permitted");
    const left = await asSystem((tx) => tx.selectFrom("staff").select("user_id").where("user_id", "in", [ada, ben]).where("active", "=", true).execute());
    expect(left).toEqual([{ user_id: ada }]);
  });
});

describe("photographs sent together", () => {
  it("stop at the number that belongs to the membership, each in a place of its own", async () => {
    const viewer = { userId: ada, entitlements: { photo_limit: 4 } } as Viewer;
    const pictures = await Promise.all(Array.from({ length: 6 }, () =>
      sharp(randomBytes(9 * 8 * 3), { raw: { width: 9, height: 8, channels: 3 } }).resize(540, 480, { kernel: "nearest" }).png().toBuffer()));
    // One came with the account, so there's room for three.
    const answers = await Promise.all(pictures.map((bytes) => addPhoto(viewer, bytes).then(() => "added", (error: { key?: string }) => error.key)));
    expect(answers.toSorted()).toEqual(["added", "added", "added", "photo_limit", "photo_limit", "photo_limit"]);
    const kept = await asSystem((tx) => tx.selectFrom("photos").select("position").where("user_id", "=", ada).orderBy("position").execute());
    expect(kept.map(({ position }) => position)).toEqual([0, 1, 2, 3]);
  });
});

describe("reports", () => {
  const submit = (tx: Tx, category = "harassment") => call(tx, sql`app.submit_report(${ben}::uuid, ${category}::app.report_category, 'What happened', 'profile')`);

  it("about one person end up in one case, even when both are the first", async () => {
    const eve = await newMember();
    await together(
      (hold) => asMember(ada, async (tx) => {
        await submit(tx);
        await hold();
      }),
      () => report(eve, ben, { category: "underage" }),
    );
    expect(await casesAbout(ben)).toMatchObject([{ priority: "emergency" }]);
    expect(await standingOf(ben)).toBe("restricted");
  });

  it("and what the system notices go together", async () => {
    await together(
      (hold) => asSystem(async (tx) => {
        await openCase(tx, { subjectId: ben, category: "scam_or_fraud", details: "The same words to many people." });
        await hold();
      }),
      () => report(ada, ben),
    );
    expect(await casesAbout(ben)).toHaveLength(1);
  });
});
