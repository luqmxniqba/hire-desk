import "server-only";
import { headers } from "next/headers";
import { homeRegion, regions, type Locale } from "@/i18n/config";
import { visitorAddress } from "@/server/auth/visitor";
import { asSystem, call, sql, type Tx } from "@/server/db";
import { keyedHash } from "@/server/crypto";
import { DomainError } from "@/server/errors";
import { describeDevice } from "@/lib/device";

export type ActivityKind =
  | "account_opened"
  | "signed_in"
  | "signed_in_demo"
  | "password_changed"
  | "password_reset"
  | "email_changed"
  | "two_step_on"
  | "two_step_off"
  | "recovery_code_used"
  | "session_ended"
  | "data_exported"
  | "account_paused"
  | "account_resumed"
  | "deletion_requested"
  | "deletion_cancelled";

/** Written to the member's own account activity, which they can read in Settings. */
export async function recordActivity(userId: string, kind: ActivityKind): Promise<void> {
  const device = describeDevice((await headers()).get("user-agent"));
  await asSystem((tx) => tx.insertInto("account_activity").values({ user_id: userId, kind, device }).execute());
}

/**
 * Creates the application's side of an account the first time a confirmed person arrives. Safe to
 * call on every sign-in.
 */
export async function openAccount(userId: string, locale: Locale): Promise<void> {
  const opened = await asSystem(async (tx) => {
    const known = await tx.selectFrom("accounts").select("id").where("id", "=", userId).executeTakeFirst();
    // Registration has already turned these away. This is for an address confirmed by some other route.
    if (!known && (await denied(tx, await call<string | null>(tx, sql`app.account_email(${userId}::uuid)`)))) {
      throw new DomainError("account_unavailable");
    }
    const created = await tx
      .insertInto("accounts")
      .values({ id: userId, locale, country: homeRegion, currency: regions[homeRegion].currency })
      .onConflict((c) => c.column("id").doNothing())
      .returning("id")
      .executeTakeFirst();
    await tx
      .insertInto("privacy_settings")
      .values({ user_id: userId })
      .onConflict((c) => c.column("user_id").doNothing())
      .execute();
    await tx
      .insertInto("notification_settings")
      .values({ user_id: userId })
      .onConflict((c) => c.column("user_id").doNothing())
      .execute();
    return Boolean(created);
  });
  if (opened) await recordActivity(userId, "account_opened");
}

async function denied(tx: Tx, email: string | null): Promise<boolean> {
  if (!email) return false;
  const row = await tx
    .selectFrom("denied_identifiers")
    .select("identifier_hash")
    .where("identifier_hash", "=", keyedHash(email, "denied:email"))
    .where((eb) => eb.or([eb("expires_at", "is", null), eb("expires_at", ">", new Date())]))
    .executeTakeFirst();
  return Boolean(row);
}

/** A ban outlives account deletion without anyone's address being kept. */
export const isDeniedEmail = (email: string): Promise<boolean> => asSystem((tx) => denied(tx, email));

/** For rate limits only. Hashed before it is ever stored. */
export const clientAddress = async (): Promise<string> => visitorAddress(await headers()) ?? "unknown";
