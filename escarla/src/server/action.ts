import "server-only";
import { unstable_rethrow } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { ActionResult } from "@/lib/result";
import type { AccountStatus } from "@/server/db/types.generated";
import { DomainError, fromDatabase } from "@/server/errors";
import { enforceLimit, type Limit } from "@/server/rate-limit";
import { clientAddress } from "@/server/account";
import { demandViewer, type Viewer } from "@/server/viewer";

/**
 * Every mutation goes through one of these wrappers, which means every mutation validates its
 * input on the server, establishes who is asking, applies a rate limit where one is declared, and
 * answers in the same shape. Faults are logged with a reference and never described to the visitor.
 */

type Input = FormData | Record<string, unknown> | undefined;

/** FormData to a plain object: repeated names, and names ending in [], become arrays. */
export function readInput(input: Input): Record<string, unknown> {
  if (!(input instanceof FormData)) return input ?? {};
  const result: Record<string, unknown> = {};
  for (const rawKey of new Set(input.keys())) {
    if (rawKey.startsWith("$ACTION")) continue;
    const values = input.getAll(rawKey).filter((value) => value !== "" || !rawKey.endsWith("[]"));
    if (rawKey.endsWith("[]")) result[rawKey.slice(0, -2)] = values;
    else result[rawKey] = values.length > 1 ? values : values[0];
  }
  return result;
}

async function explain(error: unknown): Promise<Extract<ActionResult<never>, { ok: false }>> {
  unstable_rethrow(error);
  const t = await getTranslations("errors");
  if (error instanceof z.ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) {
      const field = String(issue.path[0] ?? "form");
      if (fields[field]) continue;
      const key = `field.${issue.message}` as "field.invalid";
      fields[field] = t.has(key) ? t(key) : t("field.invalid");
    }
    return { ok: false, code: "invalid_request", error: t("invalid_request"), fields };
  }
  const refusal = fromDatabase(error);
  if (refusal instanceof DomainError) {
    const seconds = Number(refusal.detail);
    return {
      ok: false,
      code: refusal.key,
      detail: refusal.detail,
      error: t(refusal.key, { minutes: Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds / 60)) : 1 }),
    };
  }
  const reference = crypto.randomUUID().slice(0, 8);
  console.error(`[action] fault ${reference}`, error);
  return { ok: false, code: "unexpected", detail: reference, error: t("unexpected") };
}

type Options<S extends z.ZodType> = { input: S; limit?: Limit };

/** Open to anyone: registration, sign-in, contact. Limits are counted per network address. */
export function publicAction<S extends z.ZodType, T>(
  options: Options<S>,
  run: (input: z.output<S>) => Promise<T>,
): (input?: Input) => Promise<ActionResult<T>> {
  return async (raw) => {
    try {
      const input = options.input.parse(readInput(raw));
      if (options.limit) await enforceLimit(options.limit, await clientAddress());
      return { ok: true, data: await run(input) };
    } catch (error) {
      return explain(error);
    }
  };
}

/** For signed-in members. Limits are counted per member. */
export function memberAction<S extends z.ZodType, T>(
  options: Options<S> & { allow?: AccountStatus[] },
  run: (context: { viewer: Viewer; input: z.output<S> }) => Promise<T>,
): (input?: Input) => Promise<ActionResult<T>> {
  return async (raw) => {
    try {
      const viewer = await demandViewer({ allow: options.allow });
      const input = options.input.parse(readInput(raw));
      if (options.limit) await enforceLimit(options.limit, viewer.userId);
      return { ok: true, data: await run({ viewer, input }) };
    } catch (error) {
      return explain(error);
    }
  };
}

/** For staff. The permission is checked here and again inside the database. */
export function staffAction<S extends z.ZodType, T>(
  options: Options<S> & { permission: string },
  run: (context: { viewer: Viewer; input: z.output<S> }) => Promise<T>,
): (input?: Input) => Promise<ActionResult<T>> {
  return async (raw) => {
    try {
      const { demandStaff } = await import("@/server/staff");
      const viewer = await demandStaff(options.permission);
      const input = options.input.parse(readInput(raw));
      return { ok: true, data: await run({ viewer, input }) };
    } catch (error) {
      return explain(error);
    }
  };
}
