"use server";

import { z } from "zod";
import { emergencyCategories, limits, reportCategories, type ReportCategory } from "@/lib/vocabulary";
import { ticked } from "@/features/profile/schema";
import { memberAction } from "@/server/action";
import { seal, unsealOrNull } from "@/server/crypto";
import { afterCommit, asMember, asSystem, call, sql, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { publish, userTopic } from "@/server/realtime";
import { alertAboutReport } from "@/server/safety/alert";
import { askedBy, checkPictured, picturedFields } from "./pictured";
import type { EvidenceLine, ReportSource } from "./source";

const publicId = z.string().regex(/^[a-zA-Z0-9]{6,32}$/, "invalid");
const uuid = z.uuid("invalid");

async function find(tx: Tx, id: string): Promise<string> {
  const user = await call<string | null>(tx, sql`app.find_member(${id})`);
  if (!user) throw new DomainError("member_unavailable");
  return user;
}

/**
 * A sealed copy of what was said, so that ending a connection or deleting a conversation cannot
 * destroy the evidence. Runs as the system because the connection may already be over; it only
 * ever looks inside the conversation these two people shared, at what the reporter was shown.
 */
async function copyMessages(me: string, them: string, messageId: string | undefined): Promise<string | null> {
  return asSystem(async (tx) => {
    const conversation = await tx
      .selectFrom("conversation_members as mine")
      .innerJoin("conversation_members as theirs", "theirs.conversation_id", "mine.conversation_id")
      .select("mine.conversation_id as id")
      .where("mine.user_id", "=", me)
      .where("theirs.user_id", "=", them)
      .executeTakeFirst();
    if (!conversation) return null;
    const seen = tx
      .selectFrom("messages")
      .where("conversation_id", "=", conversation.id)
      .where((where) => where.or([where("state", "=", "delivered"), where("sender_id", "=", me)]));
    const marked = messageId
      ? await seen.select("created_at").where("id", "=", messageId).executeTakeFirst()
      : undefined;
    if (messageId && !marked) return null;
    const until = marked ? new Date(new Date(marked.created_at).getTime() + 5 * 60_000) : new Date();
    const messages = await seen
      .select(["id", "sender_id", "kind", "body_cipher", "created_at"])
      .where("created_at", "<=", until)
      .orderBy("created_at", "desc")
      .limit(12)
      .execute();
    const copy: EvidenceLine[] = messages.reverse().map((message) => ({
      at: new Date(message.created_at).toISOString(),
      from: message.sender_id === me ? "reporter" : "them",
      reported: message.id === messageId,
      text: message.kind === "image" ? "[picture]" : (unsealOrNull(message.body_cipher, "message", conversation.id) ?? ""),
    }));
    return copy.length > 0 ? seal(JSON.stringify(copy), "evidence", "report") : null;
  });
}

export const report = memberAction(
  {
    input: z.object({
      person: publicId,
      category: z.enum(reportCategories, "choose_one"),
      details: z.string().trim().max(limits.reportDetails, "too_long").default(""),
      source: z.enum(["profile", "photo", "message"] satisfies ReportSource["kind"][]),
      message: uuid.optional(),
      photo: uuid.optional(),
      block: ticked,
      ...picturedFields,
    }).superRefine((input, context) => checkPictured(input.category, input, context)),
    limit: "report",
    // Someone whose account is limited may still need help with another member.
    allow: ["paused", "suspended", "banned", "deletion_scheduled"],
  },
  async ({ viewer, input }) => {
    const subject = await asMember(viewer.userId, (tx) => find(tx, input.person));
    const pictured = askedBy(input.category, input);
    const evidence = input.source === "message" ? await copyMessages(viewer.userId, subject, input.message) : null;
    const receipt = await asMember(viewer.userId, async (tx) => {
      const reference = await call<string>(
        tx,
        sql`app.submit_report(
          ${subject}::uuid, ${input.category}::app.report_category, ${input.details}, ${input.source},
          ${input.message ?? null}::uuid, ${input.photo ?? null}::uuid, ${evidence}, ${input.block}, ${pictured}
        )`,
      );
      const hours = await call<Record<"emergency" | "urgent" | "routine", number>>(tx, sql`app.setting('report_response_hours')`);
      const priority = await call<keyof typeof hours>(tx, sql`app.report_priority(${input.category}::app.report_category)`);
      if (input.block) afterCommit(() => publish({ topic: userTopic(subject), event: "connection", payload: {} }));
      return { reference, hours: hours[priority], blocked: input.block, grave: isGrave(input.category), removal: pictured !== null };
    });
    if (emergencyCategories.includes(input.category) || pictured) await alertAboutReport(receipt.reference);
    return receipt;
  },
);

const isGrave = (category: ReportCategory) =>
  emergencyCategories.includes(category) || category === "intimate_image_abuse";

export const block = memberAction({ input: z.object({ person: publicId }) }, async ({ viewer, input }) => {
  await asMember(viewer.userId, async (tx) => {
    const subject = await find(tx, input.person);
    await call(tx, sql`app.block_member(${subject}::uuid)`);
    afterCommit(() => publish({ topic: userTopic(subject), event: "connection", payload: {} }));
  });
  return null;
});

export const endConnection = memberAction({ input: z.object({ person: publicId }) }, async ({ viewer, input }) => {
  await asMember(viewer.userId, async (tx) => {
    const subject = await find(tx, input.person);
    await call(tx, sql`app.end_match(${subject}::uuid)`);
    afterCommit(() => publish({ topic: userTopic(subject), event: "connection", payload: {} }));
  });
  return null;
});
