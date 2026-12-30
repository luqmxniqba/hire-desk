"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { limits } from "@/lib/vocabulary";
import { memberAction } from "@/server/action";
import { openersFor, translate } from "@/server/assist/conversation";
import { afterCommit, asMember, call, sql } from "@/server/db";
import { DomainError } from "@/server/errors";
import { conversationTopic, publish } from "@/server/realtime";
import { readMessage } from "./data";
import { deliver, pace } from "./send";

const uuid = z.uuid("invalid");
const inConversation = z.object({ conversation: uuid });

export const send = memberAction(
  {
    input: inConversation.extend({
      client: uuid,
      // Only the length is checked here. What the words say is weighed in `deliver`, which can ask the
      // writer to think again or hold the message for a person, and never just refuses it.
      text: z.string().trim().min(1, "required").max(limits.message, "too_long"),
      /** They have read the notice and want it sent as it is. */
      confirmed: z.boolean().default(false),
    }),
  },
  async ({ viewer, input }) => {
    await pace(viewer);
    return deliver(viewer, { kind: "text", ...input });
  },
);

export const archive = memberAction(
  { input: inConversation.extend({ archived: z.boolean() }) },
  async ({ viewer, input }) => {
    const changed = await asMember(viewer.userId, (tx) =>
      tx
        .updateTable("conversation_members")
        .set({ archived_at: input.archived ? new Date() : null })
        .where("conversation_id", "=", input.conversation)
        .where("user_id", "=", viewer.userId)
        .executeTakeFirst(),
    );
    if (Number(changed.numUpdatedRows) === 0) throw new DomainError("not_found");
    return null;
  },
);

/** Lifts the veil. For a picture that opens once, this is what starts its thirty seconds. */
export const openPicture = memberAction(
  { input: inConversation.extend({ message: uuid }) },
  async ({ viewer, input }) =>
    asMember(viewer.userId, async (tx) => {
      const opened = await call<boolean>(tx, sql`app.reveal_attachment(${input.message}::uuid)`);
      if (!opened) throw new DomainError("not_found");
      // Tells the sender's page that it has been opened.
      afterCommit(() => publish({ topic: conversationTopic(input.conversation), event: "message", payload: { id: input.message } }));
      return readMessage(tx, viewer, input.conversation, input.message);
    }),
);

export const suggestOpeners = memberAction(
  { input: inConversation.extend({ round: z.number().int().min(0).max(20).default(0) }), limit: "assist" },
  async ({ viewer, input }) => openersFor(viewer, await getLocale(), input.conversation, input.round),
);

/** Either a message that was received, named by id, or a draft of the member's own. Nothing is stored. */
export const translateText = memberAction(
  {
    input: inConversation.extend({ message: uuid.optional(), draft: z.string().trim().max(limits.message).optional() }),
    limit: "assist",
  },
  async ({ viewer, input }) => {
    if (!viewer.entitlements.translation) throw new DomainError("membership_required");
    const locale = await getLocale();
    const { message: id, draft } = input;
    if (id) {
      const { message, other } = await asMember(viewer.userId, async (tx) => ({
        message: await readMessage(tx, viewer, input.conversation, id),
        other: await call<string>(tx, sql`app.other_member(${input.conversation}::uuid)`),
      }));
      return { text: await translate(viewer, message.text, { into: locale, by: message.mine ? viewer.userId : other }) };
    }
    if (!draft) throw new DomainError("invalid_request");
    return { text: await translate(viewer, draft, { outOf: locale }) };
  },
);
