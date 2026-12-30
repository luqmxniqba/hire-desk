import "server-only";
import { sql, type Tx } from "@/server/db";
import type { AccountStatus, VerificationStatus } from "@/server/db/types.generated";
import { canStaff } from "@/server/staff";
import { verificationProvider } from "@/server/verification";
import type { Viewer } from "@/server/viewer";
import { day } from "./words";

type Check = { status: VerificationStatus; started_at: Date; expires_at: Date | null };

/** The check that says how things stand: one the team is waiting for, or else the latest. */
export const latestCheck = (tx: Tx, userId: string): Promise<Check | undefined> =>
  tx
    .selectFrom("verifications")
    .select(["status", "started_at", "expires_at"])
    .where("user_id", "=", userId)
    .orderBy(sql`status = 'requested'`, "desc")
    .orderBy("started_at", "desc")
    .executeTakeFirst();

export function identity(check: Check | undefined): string {
  if (check?.status === "requested") return `Check asked for on ${day(check.started_at)}`;
  if (check?.status === "needs_review") return "Waiting for a person, under Identity checks";
  if (check?.status === "verified") return !check.expires_at || check.expires_at > new Date() ? "Verified" : "Has to be checked again";
  return "Not verified";
}

/** Only while they could do one, and only if none is already on its way. */
export const mayAskForCheck = (viewer: Viewer, account: AccountStatus, check: Check | undefined): boolean =>
  canStaff(viewer, "verification.decide") &&
  verificationProvider() !== null &&
  ["active", "restricted", "paused"].includes(account) &&
  !["requested", "needs_review"].includes(check?.status ?? "");
