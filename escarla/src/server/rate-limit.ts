import "server-only";
import { asSystem, rowsOf, sql } from "@/server/db";
import { keyedHash } from "@/server/crypto";
import { DomainError } from "@/server/errors";

/**
 * Limits are counted in the database, so they hold across every server instance. Buckets are
 * keyed hashes: an address or email is never written down.
 */
const limits = {
  "sign-in:address": { limit: 30, window: 15 * 60 },
  // Counted for one account from one address, so that nobody can lock somebody else out by guessing.
  "sign-in:person": { limit: 10, window: 15 * 60 },
  // Guesses at one account from anywhere at all.
  "sign-in:email": { limit: 100, window: 15 * 60 },
  // Asked for again, by somebody who is already signed in.
  "password": { limit: 10, window: 15 * 60 },
  "sign-up:address": { limit: 8, window: 60 * 60 },
  "code:check": { limit: 8, window: 15 * 60 },
  "code:send": { limit: 4, window: 15 * 60 },
  "photo:upload": { limit: 30, window: 60 * 60 },
  "like:burst": { limit: 20, window: 60 },
  "message:burst": { limit: 12, window: 15 },
  "report": { limit: 20, window: 60 * 60 },
  "assist": { limit: 40, window: 60 * 60 },
  "support": { limit: 10, window: 60 * 60 },
  "export": { limit: 3, window: 24 * 60 * 60 },
  "verification": { limit: 6, window: 24 * 60 * 60 },
  "contact": { limit: 5, window: 60 * 60 },
  "billing": { limit: 20, window: 60 * 60 },
  "typing": { limit: 60, window: 60 },
} as const;
export type Limit = keyof typeof limits;

export async function hitLimit(name: Limit, subject: string) {
  const { limit, window } = limits[name];
  const bucket = `${name}:${keyedHash(subject.toLowerCase(), "rate-limit").slice(0, 32)}`;
  const [row] = await asSystem((tx) =>
    rowsOf<{ allowed: boolean; remaining: number; retry_after_seconds: number }>(
      tx,
      sql`app.hit_rate_limit(${bucket}, ${limit}, ${window})`,
    ),
  );
  return row!;
}

export async function enforceLimit(name: Limit, subject: string): Promise<void> {
  const result = await hitLimit(name, subject);
  if (!result.allowed) throw new DomainError("too_many_attempts", String(result.retry_after_seconds));
}
