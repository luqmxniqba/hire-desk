"use server";

import { z } from "zod";
import { memberAction } from "@/server/action";
import { cancelMembership, cancelWithRefund, keepMembership, requestRefund, subscribe } from "@/server/billing/service";
import { DomainError } from "@/server/errors";
import type { Viewer } from "@/server/viewer";

const nothing = z.object({});
/** Leaving has to work for people who can no longer use anything else. */
const anyone = ["paused", "suspended", "banned", "deletion_scheduled"] as const;
const person = (viewer: Viewer) => ({ userId: viewer.userId, currency: viewer.currency, locale: viewer.locale });

export const placeOrder = memberAction(
  {
    input: z.object({
      id: z.uuid(),
      plan: z.enum(["premium", "elite"]),
      interval: z.enum(["month", "year"]),
      code: z.string().max(20).optional(),
      start: z.enum(["now", "wait"], "choose_one"),
      agreed: z.coerce.number().int().min(0),
    }),
    limit: "billing",
  },
  async ({ viewer, input }) => {
    const { startsAt } = await subscribe(person(viewer), {
      id: input.id, plan: input.plan, interval: input.interval, code: input.code || undefined, immediate: input.start === "now", agreed: input.agreed,
    });
    return { startsAt: startsAt.toISOString(), started: startsAt.getTime() <= Date.now() };
  },
);

export const cancel = memberAction({ input: nothing, limit: "billing", allow: [...anyone] }, async ({ viewer }) => {
  await cancelMembership(person(viewer));
  return null;
});

export const keep = memberAction({ input: nothing, limit: "billing" }, async ({ viewer }) => {
  await keepMembership(person(viewer));
  return null;
});

export const cancelAndRefund = memberAction({ input: nothing, limit: "billing", allow: [...anyone] }, async ({ viewer }) => cancelWithRefund(person(viewer)));

export const askForRefund = memberAction(
  {
    input: z.object({ payment: z.uuid(), kind: z.enum(["billing_error", "goodwill"], "choose_one"), reason: z.string().trim().max(1000, "too_long").default("") }),
    limit: "billing",
  },
  async ({ viewer, input }) => {
    if (input.kind === "goodwill" && input.reason.length < 3) {
      throw new z.ZodError([{ code: "custom", path: ["reason"], message: "required", input: input.reason }]);
    }
    if (viewer.status === "onboarding") throw new DomainError("not_permitted");
    await requestRefund(person(viewer), input);
    return null;
  },
);
