"use server";

import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { memberAction } from "@/server/action";
import { answerFor } from "@/server/assist/support";
import { asMember, asSystem, call, sql } from "@/server/db";
import { queueEmail } from "@/server/email";
import { alertAboutMessage } from "@/server/safety/alert";
import { ticketTopics } from "./topics";

/** Support answers everybody, including people whose account is paused, suspended or on its way out. */
const anyone = ["onboarding", "paused", "suspended", "banned", "deletion_scheduled"] as const;

export const findAnswer = memberAction(
  { input: z.object({ question: z.string().trim().min(3, "too_short").max(4200, "too_long") }), limit: "assist", allow: [...anyone] },
  async ({ viewer, input }) => answerFor(viewer, await getLocale(), input.question),
);

export const openTicket = memberAction(
  {
    input: z.object({
      topic: z.enum(ticketTopics, "choose_one"),
      subject: z.string({ error: "required" }).trim().min(3, "too_short").max(120, "too_long"),
      message: z.string({ error: "required" }).trim().min(10, "too_short").max(4000, "too_long"),
    }),
    limit: "support",
    allow: [...anyone],
  },
  async ({ viewer, input }) => {
    const { id, reference } = await asMember(viewer.userId, async (tx) => {
      const ticket = await call<string>(tx, sql`app.open_ticket(${input.topic}, ${input.subject}, ${input.message})`);
      return tx.selectFrom("support_tickets").select(["id", "reference"]).where("id", "=", ticket).executeTakeFirstOrThrow();
    });
    // The law asks us to acknowledge a complaint about personal data. We acknowledge everything.
    await asSystem((tx) =>
      queueEmail(tx, { template: "contact_received", userId: viewer.userId, locale: viewer.locale, data: { reference, path: `/support/${id}` } }),
    );
    return { id };
  },
);

export const addToTicket = memberAction(
  {
    input: z.object({ ticket: z.uuid(), message: z.string({ error: "required" }).trim().min(1, "required").max(4000, "too_long") }),
    limit: "support",
    allow: [...anyone],
  },
  async ({ viewer, input }) => {
    await asMember(viewer.userId, (tx) => call(tx, sql`app.add_to_ticket(${input.ticket}::uuid, ${input.message})`));
    await alertAboutMessage(input.ticket);
    return null;
  },
);

/** The first thing somebody says about a report they've made. What follows goes through addToTicket. */
export const writeAboutReport = memberAction(
  {
    input: z.object({ report: z.string().regex(/^EC-\d+$/), message: z.string({ error: "required" }).trim().min(1, "required").max(4000, "too_long") }),
    limit: "support",
    allow: [...anyone],
  },
  async ({ viewer, input }) => {
    const t = await getTranslations("support.reports");
    const subject = t("subject", { reference: input.report });
    const id = await asMember(viewer.userId, (tx) => call<string>(tx, sql`app.write_about_report(${input.report}, ${subject}, ${input.message})`));
    await alertAboutMessage(id);
    return { id };
  },
);
