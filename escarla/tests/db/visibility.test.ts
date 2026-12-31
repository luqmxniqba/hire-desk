import { beforeAll, describe, expect, it } from "vitest";
import { asMember, asSystem, call, rowsOf, sql } from "@/server/db";
import { connect, decide, givePlan, like, newMember, newPhotograph, refusal, sample } from "../support/people";

type Candidate = { user_id: string; public_id: string; distance_miles: number | null; photo_id: string; photo_access: string; occupation: string };
type Profile = { user_id: string; photos: { id: string; access: string }[]; occupation: string; interests: string[]; distance_miles: number | null; likes_me: boolean } | null;

const introductions = (viewer: string) => asMember(viewer, (tx) => rowsOf<Candidate>(tx, sql`app.discovery_candidates(500)`));
const isIntroduced = async (viewer: string, to: string) => (await introductions(viewer)).some((row) => row.user_id === to);
const publicId = (id: string) => asSystem(async (tx) => (await tx.selectFrom("profiles").select("public_id").where("user_id", "=", id).executeTakeFirstOrThrow()).public_id);
const look = async (viewer: string, at: string) => {
  const address = await publicId(at);
  return asMember(viewer, (tx) => call<Profile>(tx, sql`app.view_profile(${address})`));
};
const settings = (id: string, change: Partial<{ discoverable: boolean; incognito: boolean; location_precision: "area" | "region" | "country"; show_distance: boolean }>) =>
  asMember(id, (tx) => tx.updateTable("privacy_settings").set(change).where("user_id", "=", id).execute());

let ada: string;
let ben: string;
beforeAll(async () => {
  ada = await newMember({ name: "Ada", gender: "woman" });
  ben = await newMember({ name: "Ben", gender: "man" });
});

describe("introductions", () => {
  it("agree with the one rule for who may see whom, for every pair of sample members", async () => {
    const members = await asSystem((tx) => tx.selectFrom("profiles").select("user_id").where("published_at", "is not", null).execute());
    let compared = 0;
    for (const { user_id: viewer } of members) {
      const rows = await introductions(viewer);
      expect(new Set(rows.map((row) => row.user_id)).size).toBe(rows.length);
      for (const row of rows) {
        const rule = await asSystem(async (tx) => ({
          visible: await call<boolean>(tx, sql`app.can_view_profile(${viewer}::uuid, ${row.user_id}::uuid)`),
          photo: await call<string | null>(tx, sql`app.photo_access(${viewer}::uuid, ${row.photo_id}::uuid)`),
        }));
        expect(rule).toEqual({ visible: true, photo: row.photo_access });
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(80);
  });

  it("are mutual: each person fits what the other is looking for", async () => {
    expect(await isIntroduced(ada, ben)).toBe(true);
    expect(await isIntroduced(ben, ada)).toBe(true);
    const cleo = await newMember({ gender: "woman", seeking: ["woman"] });
    expect(await isIntroduced(ben, cleo)).toBe(false);
    expect(await isIntroduced(cleo, ben)).toBe(false);
    const older = await newMember({ gender: "man", born: "1950-01-01" });
    await asMember(ada, (tx) => tx.updateTable("dating_preferences").set({ age_max: 60 }).where("user_id", "=", ada).execute());
    expect(await isIntroduced(ada, older)).toBe(false);
    expect(await isIntroduced(older, ada)).toBe(false);
  });

  it("only ever include people whose identity check has passed", async () => {
    const unchecked = await newMember({ gender: "man", verified: false });
    expect(await isIntroduced(ada, unchecked)).toBe(false);
  });

  it("leave out anybody already liked, passed on or connected", async () => {
    const [cal, dan, eli] = [await newMember({ gender: "man" }), await newMember({ gender: "man" }), await newMember({ gender: "man" })];
    await like(ada, cal);
    await asMember(ada, (tx) => call(tx, sql`app.pass_member(${dan}::uuid)`));
    await connect(ada, eli);
    for (const other of [cal, dan, eli]) expect(await isIntroduced(ada, other)).toBe(false);
    // Somebody passed on may come round again after a month.
    await asSystem((tx) => tx.updateTable("passes").set({ created_at: new Date(Date.now() - 31 * 864e5) }).where("target_id", "=", dan).execute());
    expect(await isIntroduced(ada, dan)).toBe(true);
  });
});

describe("hiding", () => {
  it("means nobody new finds you, by browsing or by address, while connections still can", async () => {
    const [fay, gus, hal] = [await newMember({ gender: "woman" }), await newMember({ gender: "man" }), await newMember({ gender: "man" })];
    await connect(fay, gus);
    await settings(fay, { discoverable: false });
    expect(await isIntroduced(hal, fay)).toBe(false);
    expect(await look(hal, fay)).toBeNull();
    expect(await look(gus, fay)).not.toBeNull();
  });

  it("incognito shows you only to people you have liked, and needs the plan that includes it", async () => {
    const [ivy, jon, kit] = [await newMember({ gender: "woman" }), await newMember({ gender: "man" }), await newMember({ gender: "man" })];
    expect(await refusal(settings(ivy, { incognito: true }))).toBe("membership_required");
    await givePlan(ivy, "elite");
    await settings(ivy, { incognito: true });
    expect(await isIntroduced(jon, ivy)).toBe(false);
    expect(await look(jon, ivy)).toBeNull();
    expect(await isIntroduced(ivy, jon)).toBe(true);
    await like(ivy, jon);
    expect(await isIntroduced(jon, ivy)).toBe(true);
    expect(await look(jon, ivy)).not.toBeNull();
    expect(await look(kit, ivy)).toBeNull();
  });

  it("turns into being hidden, never into being exposed, when that plan ends", async () => {
    const liv = await newMember({ gender: "woman", plan: "elite" });
    await settings(liv, { incognito: true });
    await asSystem((tx) => tx.updateTable("subscriptions").set({ status: "ended", ended_at: new Date() }).where("user_id", "=", liv).execute());
    const now = await asMember(liv, (tx) => tx.selectFrom("privacy_settings").select(["incognito", "discoverable"]).where("user_id", "=", liv).executeTakeFirstOrThrow());
    expect(now).toEqual({ incognito: false, discoverable: false });
    expect(await look(ben, liv)).toBeNull();
  });
});

describe("blocking", () => {
  it("makes each person invisible to the other, in every direction", async () => {
    const [mia, ned] = [await newMember({ gender: "woman" }), await newMember({ gender: "man" })];
    await connect(mia, ned);
    await asMember(mia, (tx) => call(tx, sql`app.block_member(${ned}::uuid)`));
    for (const [viewer, other] of [[mia, ned], [ned, mia]] as const) {
      expect(await isIntroduced(viewer, other)).toBe(false);
      expect(await look(viewer, other)).toBeNull();
      expect(await refusal(like(viewer, other))).toBe("member_unavailable");
    }
  });
});

describe("somebody who is not active", () => {
  it.each(["paused", "suspended", "banned", "deletion_scheduled"] as const)("cannot be seen while %s, not even by a connection", async (state) => {
    const [ora, pip] = [await newMember({ gender: "woman" }), await newMember({ gender: "man" })];
    await connect(ora, pip);
    if (state === "suspended") await decide(ora, { kind: "suspension", days: 7 });
    else if (state === "banned") await decide(ora, { kind: "ban" });
    else {
      await asSystem(async (tx) => {
        await tx.updateTable("accounts").set(state === "paused" ? { paused_at: new Date() } : { deletion_due_at: new Date(Date.now() + 864e5) }).where("id", "=", ora).execute();
        await call(tx, sql`app.settle_account(${ora}::uuid)`);
      });
    }
    expect(await look(pip, ora)).toBeNull();
    expect(await look(ben, ora)).toBeNull();
    expect(await isIntroduced(ben, ora)).toBe(false);
  });
});

describe("photographs", () => {
  it("are clear, covered or not mentioned at all, as their owner chose", async () => {
    const [una, vic, wes] = [await newMember({ gender: "woman" }), await newMember({ gender: "man" }), await newMember({ gender: "man" })];
    const shared = await newPhotograph(una, { position: 1, audience: "connections" });
    const hidden = await newPhotograph(una, { position: 2, audience: "hidden" });
    const waiting = await newPhotograph(una, { position: 3, status: "pending" });
    await connect(una, wes);
    const seen = async (viewer: string) => new Map((await look(viewer, una))!.photos.map((photo) => [photo.id, photo.access]));
    const stranger = await seen(vic);
    expect([stranger.get(shared), stranger.has(hidden), stranger.has(waiting)]).toEqual(["veiled", false, false]);
    const connection = await seen(wes);
    expect([connection.get(shared), connection.has(hidden), connection.has(waiting)]).toEqual(["clear", false, false]);
    const own = await seen(una);
    expect([own.get(shared), own.get(hidden), own.get(waiting)]).toEqual(["clear", "clear", "clear"]);
  });
});

describe("fields and places", () => {
  it("keeps a detail back until two people are connected, or for good", async () => {
    const [xia, yan, zed] = [await newMember({ gender: "woman" }), await newMember({ gender: "man" }), await newMember({ gender: "man" })];
    await asMember(xia, (tx) => tx.updateTable("profiles")
      .set({ occupation: "Surgeon", field_audience: JSON.stringify({ occupation: "connections", interests: "hidden" }) }).where("user_id", "=", xia).execute());
    await connect(xia, zed);
    expect(await look(yan, xia)).toMatchObject({ occupation: "", interests: [] });
    expect((await introductions(yan)).find((row) => row.user_id === xia)).toMatchObject({ occupation: "" });
    expect(await look(zed, xia)).toMatchObject({ occupation: "Surgeon", interests: [] });
  });

  it("gives a distance only to people who show it, and only from their town", async () => {
    const [abe, bea] = [await newMember({ gender: "man", area: "bristol" }), await newMember({ gender: "woman", area: "london" })];
    expect((await look(abe, bea))!.distance_miles).toBeNull();
    await settings(bea, { show_distance: true });
    expect((await look(abe, bea))!.distance_miles).toBeGreaterThan(80);
    await settings(bea, { location_precision: "region" });
    expect((await look(abe, bea))!.distance_miles).toBeNull();
    expect((await introductions(abe)).find((row) => row.user_id === bea)!.distance_miles).toBeNull();
  });

  it("cannot be used to work out a town somebody keeps to themselves", async () => {
    // Shown as a country, so every distance that includes any of it includes them.
    const [cat, dov] = [await newMember({ gender: "woman", area: "glasgow" }), await newMember({ gender: "man", area: "london" })];
    await settings(cat, { location_precision: "country" });
    await asMember(dov, (tx) => tx.updateTable("dating_preferences").set({ distance_miles: 25 }).where("user_id", "=", dov).execute());
    expect(await isIntroduced(dov, cat)).toBe(true);
    await settings(cat, { location_precision: "area" });
    expect(await isIntroduced(dov, cat)).toBe(false);
  });
});

describe("who has liked you", () => {
  it("is a number to everybody and a name only with the plan that includes it", async () => {
    const [eve, fox] = [await newMember({ gender: "woman" }), await newMember({ gender: "man" })];
    await like(fox, eve);
    const incoming = () => asMember(eve, (tx) => rowsOf<{ user_id: string | null; revealed: boolean; photo_id: string | null }>(tx, sql`app.incoming_likes()`));
    expect(await incoming()).toMatchObject([{ user_id: null, photo_id: null, revealed: false }]);
    expect((await look(eve, fox))!.likes_me).toBe(false);
    const notice = await asMember(eve, (tx) => tx.selectFrom("notifications").select("actor_id").where("kind", "=", "like").executeTakeFirstOrThrow());
    expect(notice.actor_id).toBeNull();
    await givePlan(eve, "premium");
    expect(await incoming()).toMatchObject([{ user_id: fox, revealed: true }]);
    expect((await look(eve, fox))!.likes_me).toBe(true);
  });
});

it("a stranger’s sample profile never carries the owner’s account details", async () => {
  const text = JSON.stringify(await look(sample("theo"), sample("clara")));
  for (const secret of ["email", "birth_date", "storage_key", "content_hash", "last_active_at"]) expect(text).not.toContain(secret);
});
