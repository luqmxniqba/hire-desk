"use server";

import { z } from "zod";
import { memberAction } from "@/server/action";
import { asMember, call, sql } from "@/server/db";

/** Appeals are open to everybody, whatever the decision did to their account. */
export const appeal = memberAction(
  {
    input: z.object({ decision: z.uuid(), statement: z.string({ error: "required" }).trim().min(10, "too_short").max(3000, "too_long") }),
    limit: "support",
    allow: ["onboarding", "paused", "suspended", "banned", "deletion_scheduled"],
  },
  async ({ viewer, input }) => {
    await asMember(viewer.userId, (tx) => call(tx, sql`app.submit_appeal(${input.decision}::uuid, ${input.statement})`));
    return null;
  },
);
