"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { withLocale } from "@/i18n/paths";
import { publicAction, memberAction } from "@/server/action";
import { recordActivity } from "@/server/account";
import { auth } from "@/server/auth";
import { openDemonstrationSession } from "@/server/auth/local";
import { asMember } from "@/server/db";
import { demoId } from "@/server/demo/ids";
import { env, isDemo } from "@/server/env";
import { DomainError } from "@/server/errors";
import { recordOutcome } from "@/server/verification";
import { personas, team } from "./personas";

const keys = [...personas, ...team].map((person) => person.key) as [string, ...string[]];

export const openAs = publicAction({ input: z.object({ key: z.enum(keys) }) }, async ({ key }) => {
  if (!isDemo()) throw new DomainError("not_found");
  await openDemonstrationSession(demoId(key));
  await recordActivity(demoId(key), "signed_in_demo");
  redirect(key.startsWith("staff-") ? "/admin" : "/home");
});

export const leaveDemonstration = publicAction({ input: z.object({}) }, async () => {
  if (!isDemo()) throw new DomainError("not_found");
  await (await auth()).signOut();
  redirect("/demo");
});

const outcomes = {
  verified: { over18: true, photoMatched: true },
  unclear: { over18: true, photoMatched: null, failureCode: "photo_unclear" },
  expired: { over18: true, photoMatched: false, failureCode: "photo_mismatch" },
  underage: { over18: false, photoMatched: true, failureCode: "underage" },
} as const;

/** Stands in for a provider's webhook. Only the person being checked can press the button. */
export const simulateOutcome = memberAction(
  { input: z.object({ id: z.uuid(), outcome: z.enum(["verified", "unclear", "expired", "underage"]) }) },
  async ({ viewer, input }) => {
    if (env().verificationProvider !== "simulated") throw new DomainError("not_found");
    const own = await asMember(viewer.userId, (tx) =>
      tx.selectFrom("verifications").select("id").where("id", "=", input.id).where("user_id", "=", viewer.userId).executeTakeFirst(),
    );
    if (!own) throw new DomainError("not_found");
    await recordOutcome(input.id, outcomes[input.outcome]);
    redirect(withLocale("/home", viewer.locale));
  },
);
