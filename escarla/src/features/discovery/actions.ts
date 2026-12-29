"use server";

import { after } from "next/server";
import { z } from "zod";
import { limits } from "@/lib/vocabulary";
import { words } from "@/features/profile/schema";
import { memberAction } from "@/server/action";
import { noteSubject } from "@/server/notes";
import { seal } from "@/server/crypto";
import { afterCommit, asMember, asSystem, call, rowsOf, sql, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { emailNotice } from "@/server/notices";
import { hitLimit } from "@/server/rate-limit";
import { publish, userTopic } from "@/server/realtime";
import { raiseSignal } from "@/server/safety/signals";

const person = z.object({ person: z.string().regex(/^[a-zA-Z0-9]{6,32}$/, "invalid") });

/** The browser knows people by public id only. Whoever cannot be seen cannot be acted on either. */
async function find(tx: Tx, publicId: string): Promise<string> {
  const id = await call<string | null>(tx, sql`app.find_member(${publicId})`);
  if (!id) throw new DomainError("member_unavailable");
  return id;
}

export const like = memberAction(
  { input: person.extend({ note: words(limits.likeNote).default("") }) },
  async ({ viewer, input }) => {
    const pace = await hitLimit("like:burst", viewer.userId);
    if (!pace.allowed) {
      await asSystem((tx) => raiseSignal(tx, { userId: viewer.userId, kind: "velocity", score: 35, detail: { what: "likes" } }));
      throw new DomainError("too_many_attempts", String(pace.retry_after_seconds));
    }
    const result = await asMember(viewer.userId, async (tx) => {
      const target = await find(tx, input.person);
      const [answer] = await rowsOf<{ matched: boolean; conversation_id: string | null }>(
        tx,
        sql`app.send_like(${target}::uuid, ${input.note || null})`,
      );
      const matched = Boolean(answer?.matched);
      afterCommit(() => {
        publish({ topic: userTopic(target), event: matched ? "connection" : "notification", payload: {} });
        if (matched) publish({ topic: userTopic(viewer.userId), event: "connection", payload: {} });
      });
      return {
        target,
        matched,
        conversation: answer?.conversation_id ?? null,
        left: await call<number>(tx, sql`app.likes_left(${viewer.userId}::uuid)`),
      };
    });
    after(() =>
      result.matched
        ? emailNotice(result.target, "new_connection", {
            name: viewer.displayName ?? undefined,
            path: `/messages/${result.conversation}`,
          })
        : emailNotice(result.target, "new_like", { path: "/connections?list=likes" }),
    );
    return { matched: result.matched, conversation: result.conversation, left: result.left };
  },
);

export const unlike = memberAction({ input: person }, async ({ viewer, input }) => {
  await asMember(viewer.userId, async (tx) => call(tx, sql`app.withdraw_like(${await find(tx, input.person)}::uuid)`));
  return null;
});

export const pass = memberAction({ input: person }, async ({ viewer, input }) => {
  await asMember(viewer.userId, async (tx) => call(tx, sql`app.pass_member(${await find(tx, input.person)}::uuid)`));
  return null;
});

export const unpass = memberAction({ input: person }, async ({ viewer, input }) => {
  await asMember(viewer.userId, async (tx) =>
    tx.deleteFrom("passes").where("user_id", "=", viewer.userId).where("target_id", "=", await find(tx, input.person)).execute(),
  );
  return null;
});

export const save = memberAction({ input: person.extend({ saved: z.boolean() }) }, async ({ viewer, input }) => {
  await asMember(viewer.userId, async (tx) => {
    const target = await find(tx, input.person);
    if (input.saved) {
      await tx.insertInto("favourites").values({ user_id: viewer.userId, target_id: target })
        .onConflict((conflict) => conflict.doNothing()).execute();
    } else {
      await tx.deleteFrom("favourites").where("user_id", "=", viewer.userId).where("target_id", "=", target).execute();
    }
  });
  return null;
});

/** For the writer's eyes only. Sealed before it is stored, and gone when the connection ends. */
export const saveNote = memberAction(
  { input: person.extend({ note: z.string().trim().max(limits.privateNote, "too_long") }) },
  async ({ viewer, input }) => {
    if (!viewer.entitlements.private_notes) throw new DomainError("membership_required");
    await asMember(viewer.userId, async (tx) => {
      const target = await find(tx, input.person);
      if (input.note === "") {
        await tx.deleteFrom("private_notes").where("target_id", "=", target).execute();
        return;
      }
      const sealed = seal(input.note, "note", noteSubject(viewer.userId, target));
      await tx.insertInto("private_notes").values({ user_id: viewer.userId, target_id: target, body_cipher: sealed })
        .onConflict((conflict) => conflict.columns(["user_id", "target_id"]).doUpdateSet({ body_cipher: sealed }))
        .execute();
    });
    return null;
  },
);
