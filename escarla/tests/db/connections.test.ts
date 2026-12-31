import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { asMember, asStaff, asSystem, call, rowsOf, sql } from "@/server/db";
import { seal, unseal } from "@/server/crypto";
import { colleague, connect, givePlan, like, newMember, refusal, write } from "../support/people";

const notices = (id: string) =>
  asMember(id, (tx) => tx.selectFrom("notifications").select(["kind", "actor_id", "subject_id", "read_at"]).orderBy("created_at").execute());
const readable = (id: string, conversation: string) =>
  asMember(id, (tx) => tx.selectFrom("messages").select(["id", "body_cipher", "state"]).where("conversation_id", "=", conversation).orderBy("created_at").execute());
const act = (id: string, expression: ReturnType<typeof sql>) => asMember(id, (tx) => call<unknown>(tx, expression));

let ada: string;
let ben: string;
beforeEach(async () => {
  ada = await newMember({ name: "Ada", gender: "woman" });
  ben = await newMember({ name: "Ben", gender: "man" });
});

describe("liking", () => {
  it("opens a conversation once it is mutual, and tells both people", async () => {
    expect(await like(ada, ben)).toEqual({ matched: false, conversation_id: null });
    expect((await notices(ben)).map((n) => n.kind)).toEqual(["like"]);
    const answer = await like(ben, ada);
    expect(answer.matched).toBe(true);
    expect((await notices(ada)).at(-1)).toMatchObject({ kind: "match", actor_id: ben, subject_id: answer.conversation_id });
    // The match replaces the news that somebody liked them.
    expect(await notices(ben)).toMatchObject([{ kind: "match", actor_id: ada, subject_id: answer.conversation_id }]);
    for (const id of [ada, ben]) {
      const list = await asMember(id, (tx) => rowsOf<{ conversation_id: string }>(tx, sql`app.my_connections()`));
      expect(list.map((row) => row.conversation_id)).toEqual([answer.conversation_id]);
    }
  });

  it("makes one connection however the two likes arrive", async () => {
    const [one, other] = await Promise.all([like(ada, ben), like(ben, ada)]);
    expect([one.matched, other.matched].filter(Boolean)).toHaveLength(1);
    const matches = await asSystem((tx) => tx.selectFrom("matches").select("id").where("user_a", "in", [ada, ben]).where("user_b", "in", [ada, ben]).execute());
    expect(matches).toHaveLength(1);
  });

  it("said twice counts once", async () => {
    await like(ada, ben);
    await like(ada, ben);
    const left = await asMember(ada, (tx) => call<number>(tx, sql`app.likes_left(${ada}::uuid)`));
    expect(left).toBe(9);
  });

  it("has a daily limit, higher with a paid plan", async () => {
    const people = await Promise.all(Array.from({ length: 11 }, () => newMember({ gender: "man" })));
    for (const other of people.slice(0, 10)) await like(ada, other);
    expect(await refusal(like(ada, people[10]!))).toBe("like_limit");
    await givePlan(ada, "premium");
    expect((await like(ada, people[10]!)).matched).toBe(false);
  });

  it("needs a finished, checked and active account", async () => {
    const unchecked = await newMember({ verified: false });
    expect(await refusal(like(unchecked, ben))).toBe("verification_required");
    const unfinished = await newMember({ onboarded: false, verified: false });
    expect(await refusal(like(unfinished, ben))).toBe("onboarding_incomplete");
    expect(await refusal(like(ada, ada))).toBe("member_unavailable");
  });

  it("carries a note only with the plan that includes one", async () => {
    await like(ada, ben, "I liked your answer about trains");
    await givePlan(ben, "premium");
    const seen = () => asMember(ben, (tx) => rowsOf<{ note: string | null }>(tx, sql`app.incoming_likes()`));
    expect((await seen())[0]!.note).toBeNull();
    const cal = await newMember({ gender: "woman", plan: "premium" });
    await like(cal, ben, "I liked your answer about trains");
    expect((await seen())[0]!.note).toBe("I liked your answer about trains");
  });

  it("can be taken back, along with its notice, until it is mutual", async () => {
    await like(ada, ben);
    await act(ada, sql`app.withdraw_like(${ben}::uuid)`);
    expect(await notices(ben)).toEqual([]);
    expect((await like(ben, ada)).matched).toBe(false);
    await like(ada, ben);
    expect(await refusal(act(ada, sql`app.withdraw_like(${ben}::uuid)`))).toBe("already_matched");
  });
});

describe("messages", () => {
  it("reach the other person, are stored encrypted and mark the conversation unread", async () => {
    const conversation = await connect(ada, ben);
    const sent = await write(ada, conversation, "Shall we meet at the gallery?");
    expect(sent).toMatchObject({ recipient_id: ben, state: "delivered" });
    const [stored] = await readable(ben, conversation);
    expect(stored!.body_cipher).not.toContain("gallery");
    expect(unseal(stored!.body_cipher!, "message", conversation)).toBe("Shall we meet at the gallery?");
    const [row] = await asMember(ben, (tx) => rowsOf<{ unread: number }>(tx, sql`app.my_connections()`));
    expect(row!.unread).toBe(1);
    await act(ben, sql`app.mark_read(${conversation}::uuid)`);
    const [after] = await asMember(ben, (tx) => rowsOf<{ unread: number }>(tx, sql`app.my_connections()`));
    expect(after!.unread).toBe(0);
  });

  it("cannot be read, sent or acknowledged by anybody else", async () => {
    const conversation = await connect(ada, ben);
    await write(ada, conversation);
    const eve = await newMember();
    expect(await readable(eve, conversation)).toEqual([]);
    expect(await refusal(write(eve, conversation))).toBe("conversation_closed");
    expect(await act(eve, sql`app.mark_read(${conversation}::uuid)`)).toBe(false);
    expect(await act(eve, sql`app.signal_typing(${conversation}::uuid)`)).toBe(false);
    expect(await act(eve, sql`app.can_join_topic(${`conversation:${conversation}`})`)).toBe(false);
    expect(await act(eve, sql`app.can_join_topic(${`user:${ada}`})`)).toBe(false);
    expect(await act(ada, sql`app.can_join_topic(${`conversation:${conversation}`})`)).toBe(true);
    expect(await act(ada, sql`app.can_join_topic('conversation:not-an-id')`)).toBe(false);
  });

  it("stop at five until there has been an answer", async () => {
    const conversation = await connect(ada, ben);
    for (let n = 0; n < 5; n += 1) await write(ada, conversation, `Hello ${n}`);
    expect(await refusal(write(ada, conversation))).toBe("awaiting_reply");
    await write(ben, conversation, "Hello!");
    expect((await write(ada, conversation)).state).toBe("delivered");
  });

  it("sent twice from the same device arrive once", async () => {
    const conversation = await connect(ada, ben);
    const client = randomUUID();
    const one = await write(ada, conversation, "Once", { client });
    const again = await write(ada, conversation, "Once", { client });
    expect(again.message_id).toBe(one.message_id);
    expect(await readable(ben, conversation)).toHaveLength(1);
  });

  it("with a picture sent twice arrive once too, and the second file goes", async () => {
    const conversation = await connect(ada, ben);
    await write(ben, conversation);
    const client = randomUUID();
    const one = await write(ada, conversation, "", { kind: "image", client });
    const again = await write(ada, conversation, "", { kind: "image", client });
    expect(again.message_id).toBe(one.message_id);
    const { kept, leaving } = await asSystem(async (tx) => ({
      kept: await tx.selectFrom("message_attachments").select("storage_key").where("message_id", "=", one.message_id).execute(),
      leaving: await tx.selectFrom("media_deletions").select("storage_key").where("queued_at", ">", new Date(Date.now() - 60_000)).execute(),
    }));
    expect(kept).toHaveLength(1);
    expect(leaving).toHaveLength(1);
    expect(leaving).not.toEqual(kept);
  });

  it("have a pace nobody writing by hand would notice", async () => {
    const conversation = await connect(ada, ben);
    await write(ben, conversation);
    for (let n = 0; n < 20; n += 1) await write(ada, conversation, `Line ${n}`);
    expect(await refusal(write(ada, conversation))).toBe("too_many_messages");
  });

  it("carry a picture only after an answer", async () => {
    const conversation = await connect(ada, ben);
    expect(await refusal(write(ada, conversation, "", { kind: "image" }))).toBe("images_after_reply");
    await write(ben, conversation);
    expect((await write(ada, conversation, "", { kind: "image" })).state).toBe("delivered");
  });

  it("that are held stay with the sender and a reviewer", async () => {
    const conversation = await connect(ada, ben);
    const held = await write(ada, conversation, "Send me money", { state: "held" });
    expect(await readable(ben, conversation)).toEqual([]);
    expect(await readable(ada, conversation)).toHaveLength(1);
    expect((await notices(ben)).some((n) => n.kind === "message")).toBe(false);
    const open = (who: string, reason: string) => asStaff(who, (tx) => rowsOf<{ body_cipher: string }>(tx, sql`app.read_held_message(${held.message_id}::uuid, ${reason})`));
    expect(await refusal(open(colleague.moderator, "short"))).toBe("reason_required");
    expect(await refusal(open(colleague.support, "Curious about this one"))).toBe("not_permitted");
    const [row] = await open(colleague.moderator, "Checking a possible scam");
    expect(unseal(row!.body_cipher, "message", conversation)).toBe("Send me money");
    await asStaff(colleague.moderator, (tx) => call(tx, sql`app.release_message(${held.message_id}::uuid, true, 'A joke between friends')`));
    expect(await readable(ben, conversation)).toHaveLength(1);
    expect((await notices(ben)).at(-1)!.kind).toBe("message");
  });

  it("that are held cannot be delivered into a conversation somebody has left", async () => {
    const conversation = await connect(ada, ben);
    const held = await write(ada, conversation, "Send me money", { state: "held" });
    await act(ben, sql`app.end_match(${ada}::uuid)`);
    const release = asStaff(colleague.moderator, (tx) => call(tx, sql`app.release_message(${held.message_id}::uuid, true, 'A joke between friends')`));
    expect(await refusal(release)).toBe("conversation_closed");
    expect(await notices(ben)).toEqual([]);
  });
});

describe("read receipts and typing", () => {
  const share = (id: string, change: { read_receipts?: boolean; typing_indicators?: boolean }) =>
    asMember(id, (tx) => tx.updateTable("privacy_settings").set(change).where("user_id", "=", id).execute());

  it("are shared only when both people share them", async () => {
    const conversation = await connect(ada, ben);
    await share(ada, { read_receipts: false });
    await share(ben, { read_receipts: true });
    await write(ada, conversation);
    expect(await act(ben, sql`app.mark_read(${conversation}::uuid)`)).toBe(true);
    expect(await act(ada, sql`app.other_read_at(${conversation}::uuid)`)).toBeNull();
    await share(ada, { read_receipts: true });
    expect(await act(ada, sql`app.other_read_at(${conversation}::uuid)`)).not.toBeNull();
  });

  it("say nothing once somebody turns typing off", async () => {
    const conversation = await connect(ada, ben);
    await share(ada, { typing_indicators: true });
    expect(await act(ada, sql`app.signal_typing(${conversation}::uuid)`)).toBe(true);
    await share(ada, { typing_indicators: false });
    expect(await act(ada, sql`app.signal_typing(${conversation}::uuid)`)).toBe(false);
  });
});

describe("a picture to be opened once", () => {
  it("closes half a minute after it is opened, for them but not for its sender", async () => {
    const conversation = await connect(ada, ben);
    await write(ben, conversation);
    const { message_id } = await write(ada, conversation, "", { kind: "image", once: true });
    const open = (id: string) => act(id, sql`app.reveal_attachment(${message_id}::uuid)`);
    expect(await open(ada)).toBe(true);
    const before = await asSystem((tx) => tx.selectFrom("message_attachments").select("revealed_at").where("message_id", "=", message_id).executeTakeFirstOrThrow());
    expect(before.revealed_at).toBeNull();
    expect(await open(ben)).toBe(true);
    expect(await open(ben)).toBe(true);
    await asSystem((tx) => tx.updateTable("message_attachments").set({ revealed_at: new Date(Date.now() - 31_000) }).where("message_id", "=", message_id).execute());
    expect(await open(ben)).toBe(false);
    expect(await open(await newMember())).toBe(false);
  });
});

describe("ending a connection", () => {
  it("closes the conversation for both, quietly, and removes the notices about it", async () => {
    const conversation = await connect(ada, ben);
    await write(ben, conversation);
    const picture = await write(ada, conversation, "", { kind: "image" });
    await act(ben, sql`app.end_match(${ada}::uuid)`);
    for (const id of [ada, ben]) {
      expect(await readable(id, conversation)).toEqual([]);
      expect(await refusal(write(id, conversation))).toBe("conversation_closed");
      expect((await notices(id)).filter((n) => ["match", "message", "like"].includes(n.kind))).toEqual([]);
      expect(await act(id, sql`app.mark_read(${conversation}::uuid)`)).toBe(false);
      expect(await act(id, sql`app.signal_typing(${conversation}::uuid)`)).toBe(false);
      expect(await act(id, sql`app.can_join_topic(${`conversation:${conversation}`})`)).toBe(false);
    }
    expect(await act(ben, sql`app.reveal_attachment(${picture.message_id}::uuid)`)).toBe(false);
    // Who ended it is not something the other person can look up.
    expect(await refusal(asMember(ada, (tx) => tx.selectFrom("matches").select("ended_by").execute()))).toBe("no_privilege");
  });

  it("leaves both free to choose each other again, picking up where they were", async () => {
    const conversation = await connect(ada, ben);
    await write(ada, conversation, "Before");
    await act(ada, sql`app.end_match(${ben}::uuid)`);
    expect((await like(ada, ben)).matched).toBe(false);
    const again = await like(ben, ada);
    expect(again).toEqual({ matched: true, conversation_id: conversation });
    expect(await readable(ben, conversation)).toHaveLength(1);
  });

  it("by blocking also undoes likes and saved profiles, and unblocking brings nothing back", async () => {
    const conversation = await connect(ada, ben);
    await asMember(ada, (tx) => tx.insertInto("favourites").values({ user_id: ada, target_id: ben }).execute());
    await asMember(ben, (tx) => tx.insertInto("favourites").values({ user_id: ben, target_id: ada }).execute());
    await act(ada, sql`app.block_member(${ben}::uuid)`);
    const left = await asSystem(async (tx) => ({
      likes: await tx.selectFrom("likes").select("from_user").where("from_user", "in", [ada, ben]).execute(),
      saved: await tx.selectFrom("favourites").select("user_id").where("user_id", "in", [ada, ben]).execute(),
    }));
    expect(left).toEqual({ likes: [], saved: [] });
    // The person blocked is not told, and cannot lift it.
    expect(await asMember(ben, (tx) => rowsOf(tx, sql`app.my_blocks()`))).toEqual([]);
    await act(ben, sql`app.unblock_member(${ada}::uuid)`);
    expect(await refusal(like(ben, ada))).toBe("member_unavailable");
    await act(ada, sql`app.unblock_member(${ben}::uuid)`);
    expect(await refusal(write(ben, conversation))).toBe("conversation_closed");
    expect((await like(ben, ada)).matched).toBe(false);
  });
});

describe("private notes", () => {
  const note = (from: string, about: string) =>
    asMember(from, (tx) => tx.insertInto("private_notes").values({ user_id: from, target_id: about, body_cipher: seal("Allergic to nuts", "note", "x") }).execute());

  it("need the plan and a connection, and nobody else can read them", async () => {
    await connect(ada, ben);
    expect(await refusal(note(ada, ben))).toBe("no_privilege");
    await givePlan(ada, "elite");
    await note(ada, ben);
    expect(await refusal(note(ada, await newMember({ gender: "man" })))).toBe("no_privilege");
    expect(await asMember(ben, (tx) => tx.selectFrom("private_notes").select("user_id").execute())).toEqual([]);
    await act(ben, sql`app.end_match(${ada}::uuid)`);
    expect(await asMember(ada, (tx) => tx.selectFrom("private_notes").select("user_id").execute())).toEqual([]);
  });
});

it("saving a profile needs to be able to see it", async () => {
  const hidden = await newMember({ gender: "man" });
  await asMember(hidden, (tx) => tx.updateTable("privacy_settings").set({ discoverable: false }).where("user_id", "=", hidden).execute());
  expect(await refusal(asMember(ada, (tx) => tx.insertInto("favourites").values({ user_id: ada, target_id: hidden }).execute()))).toBe("no_privilege");
});
