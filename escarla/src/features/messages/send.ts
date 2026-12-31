import "server-only";
import { after } from "next/server";
import { keyedHash, seal } from "@/server/crypto";
import { afterCommit, asMember, asSystem, rowsOf, sql } from "@/server/db";
import type { MessageState } from "@/server/db/types.generated";
import { DomainError } from "@/server/errors";
import type { ProcessedImage } from "@/server/media/process";
import { emailNotice } from "@/server/notices";
import { hitLimit } from "@/server/rate-limit";
import { conversationTopic, publish, userTopic } from "@/server/realtime";
import { assessMessage, fingerprintSource, type Assessment } from "@/server/safety/assess";
import { raiseSignal } from "@/server/safety/signals";
import type { Viewer } from "@/server/viewer";
import { readMessage } from "./data";
import type { Caution, Message } from "./types";

/**
 * The one way a message leaves this site. Whatever was found in it, the sender is told plainly:
 * delivered, delivered with a caution, asked to think again, or held for a person to read.
 */

type Outgoing = { conversation: string; client: string } & (
  | { kind: "text"; text: string; confirmed: boolean }
  | { kind: "image"; image: ProcessedImage; once: boolean }
);

export type Outcome = { outcome: "sent"; message: Message } | { outcome: "nudge"; reason: Caution | "other" };

/** The same words sent to this many people in a day are worth a look. */
const copies = 3;

export async function pace(viewer: Viewer): Promise<void> {
  const rhythm = await hitLimit("message:burst", viewer.userId);
  if (rhythm.allowed) return;
  await asSystem((tx) => raiseSignal(tx, { userId: viewer.userId, kind: "velocity", score: 40, detail: { what: "messages" } }));
  throw new DomainError("too_many_messages");
}

async function countExchanged(viewer: Viewer, conversation: string): Promise<number> {
  const row = await asMember(viewer.userId, (tx) =>
    tx
      .selectFrom("messages")
      .select(sql<number>`count(*)::int`.as("count"))
      .where("conversation_id", "=", conversation)
      .executeTakeFirstOrThrow(),
  );
  return row.count;
}

export async function deliver(viewer: Viewer, outgoing: Outgoing): Promise<Outcome> {
  const { conversation, client } = outgoing;
  let assessment: Assessment = { outcome: "deliver", findings: [], caution: null };
  let digest: string | null = null;
  if (outgoing.kind === "text") {
    assessment = assessMessage(outgoing.text, {
      exchanged: await countExchanged(viewer, conversation),
      confirmed: outgoing.confirmed,
    });
    if (assessment.outcome === "nudge") return { outcome: "nudge", reason: assessment.caution ?? "other" };
    const skeleton = fingerprintSource(outgoing.text);
    digest = skeleton && keyedHash(skeleton, "message-digest");
  }

  const state: MessageState = assessment.outcome === "hold" ? "held" : "delivered";
  const attachment =
    outgoing.kind === "image"
      ? JSON.stringify({
          storage_key: outgoing.image.key,
          width: outgoing.image.width,
          height: outgoing.image.height,
          veil_data: outgoing.image.veilData,
          content_hash: outgoing.image.contentHash,
          perceptual_hash: outgoing.image.perceptualHash,
          view_once: outgoing.once,
        })
      : null;
  const body = outgoing.kind === "text" ? seal(outgoing.text, "message", conversation) : null;

  const { message, recipient } = await asMember(viewer.userId, async (tx) => {
    const [saved] = await rowsOf<{ message_id: string; recipient_id: string }>(
      tx,
      sql`app.send_message(${conversation}::uuid, ${client}::uuid, ${outgoing.kind}::app.message_kind, ${body},
        ${state}::app.message_state, ${assessment.caution}, ${attachment}::jsonb, ${digest})`,
    );
    if (state === "delivered") {
      afterCommit(() => {
        publish({ topic: conversationTopic(conversation), event: "message", payload: { id: saved!.message_id } });
        publish({ topic: userTopic(saved!.recipient_id), event: "notification", payload: {} });
      });
    }
    return { message: await readMessage(tx, viewer, conversation, saved!.message_id), recipient: saved!.recipient_id };
  });

  if (assessment.findings.length > 0 || digest) {
    await asSystem(async (tx) => {
      for (const finding of assessment.findings) {
        await raiseSignal(tx, {
          userId: viewer.userId,
          kind: finding.kind,
          score: finding.score,
          detail: { source: "message", message: message.id, held: state === "held" },
        });
      }
      if (!digest) return;
      const spread = await tx
        .selectFrom("messages")
        .select(sql<number>`count(distinct conversation_id)::int`.as("count"))
        .where("sender_id", "=", viewer.userId)
        .where("body_digest", "=", digest)
        .where("created_at", ">", new Date(Date.now() - 864e5))
        .executeTakeFirstOrThrow();
      if (spread.count >= copies) {
        await raiseSignal(tx, {
          userId: viewer.userId,
          kind: "copied_messages",
          score: Math.min(90, 40 + spread.count * 5),
          detail: { conversations: spread.count, message: message.id },
        });
      }
    });
  }
  if (state === "delivered") {
    after(() =>
      emailNotice(recipient, "new_message", { name: viewer.displayName ?? undefined, path: `/messages/${conversation}` }),
    );
  }
  return { outcome: "sent", message };
}
