"use server";

import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { emergencyCategories, reportCategories } from "@/lib/vocabulary";
import { publicAction } from "@/server/action";
import { seal, unsealOrNull } from "@/server/crypto";
import { asSystem, call, sql, type Tx } from "@/server/db";
import { queueEmail } from "@/server/email";
import { alertAboutMessage, alertTeam } from "@/server/safety/alert";
import { contactTopics, ticketTopic } from "./topics";

const message = z.object({
  name: z.string({ error: "required" }).trim().min(1, "required").max(80, "too_long"),
  email: z.email("email").max(254, "email"),
  topic: z.enum(contactTopics, "choose_one"),
  category: z.enum(reportCategories, "choose_one").optional(),
  message: z.string({ error: "required" }).trim().min(10, "too_short").max(4000, "too_long"),
  /** From the link in our reply. */
  reference: z.string().max(20).optional(),
});

/** Anyone can write to us, including people with no account who need to report something. */
export const sendContactMessage = publicAction({ input: message, limit: "contact" }, async (input) => {
  const locale = await getLocale();
  const t = await getTranslations("site.contact");
  const category = input.topic === "report" ? (input.category ?? "other") : input.topic === "images" ? "stolen_photographs" : null;

  const quoted = /\bEH-\d+\b/i.exec(`${input.reference ?? ""} ${input.message}`)?.[0].toUpperCase();
  if (quoted) {
    const earlier = await asSystem((tx) => carryOn(tx, quoted, input.email, input.message));
    if (earlier) await alertAboutMessage(earlier);
    else await asSystem((tx) => file(tx, input.message.toUpperCase().includes(quoted) ? input.message : `${quoted}\n\n${input.message}`));
    // The page can't say which of the two it was: that would tell a stranger who has written to us.
    return { reference: null };
  }
  return { reference: await asSystem((tx) => file(tx, input.message)) };

  async function file(tx: Tx, words: string): Promise<string> {
    const reference = await call<string>(
      tx,
      sql`app.receive_contact(
        ${input.name}, ${seal(input.email, "note", "contact")}, ${locale}, ${ticketTopic[input.topic]},
        ${t(`topics.${input.topic}`)}, ${words}, ${category}::app.report_category
      )`,
    );
    await queueEmail(tx, { template: "contact_received", userId: null, to: input.email, locale, data: { reference } });
    if (category && emergencyCategories.includes(category)) {
      const ticket = await tx.selectFrom("support_tickets").select("case_id").where("reference", "=", reference).executeTakeFirst();
      if (ticket?.case_id) await alertTeam(tx, ticket.case_id, "reported");
    }
    return reference;
  }
});

/** Adds to an earlier message, if it came from the same address. */
async function carryOn(tx: Tx, reference: string, email: string, words: string): Promise<string | null> {
  const ticket = await tx.selectFrom("support_tickets").select(["id", "contact_cipher"]).where("reference", "=", reference).where("user_id", "is", null).executeTakeFirst();
  const address = ticket && unsealOrNull(ticket.contact_cipher, "note", "contact");
  if (!address || address.toLowerCase() !== email.toLowerCase()) return null;
  await call(tx, sql`app.continue_ticket(${ticket.id}::uuid, null, ${words})`);
  return ticket.id;
}
