import "server-only";
import type { Locale } from "@/i18n/config";
import { keyedHash, randomToken } from "@/server/crypto";
import { afterCommit, asMember, asSystem, call, sql, type Tx } from "@/server/db";
import { queueEmail } from "@/server/email";
import { env } from "@/server/env";
import { DomainError } from "@/server/errors";
import { publish, userTopic } from "@/server/realtime";
import { openCase } from "@/server/safety/cases";
import { raiseSignal } from "@/server/safety/signals";
import type { Viewer } from "@/server/viewer";

/**
 * Identity and age checks belong to a specialist. Escarla sends the member there and is told the
 * answer: over 18 or not, and whether the live picture matched. No document, document number,
 * address or face template ever reaches this application.
 *
 * To connect a provider: implement VerificationProvider, add it to `providers`, and have its
 * webhook call recordOutcome() once the webhook's signature has been checked.
 * See docs/DEPLOYMENT.md, "Identity checks".
 */
export interface VerificationProvider {
  readonly name: string;
  /** Begins a check and says where to send the member. */
  begin(input: { verificationId: string; reference: string; locale: Locale; returnUrl: string }): Promise<{ url: string }>;
}

export type VerificationOutcome = {
  over18: boolean;
  /** Whether the live photograph matched the document. Null when the provider could not tell. */
  photoMatched: boolean | null;
  /** The provider's reason, when the answer is no. Shown to reviewers, never to other members. */
  failureCode?: string;
};

/** Stands in for a provider in demonstrations. It asks for nothing and says plainly what it is. */
const simulated: VerificationProvider = {
  name: "simulated",
  begin: async ({ verificationId }) => ({ url: `/demo/verification/${verificationId}` }),
};

const providers: Record<string, VerificationProvider> = { simulated };
export const verificationProvider = (): VerificationProvider | null => providers[env().verificationProvider] ?? null;

export async function beginVerification(viewer: Viewer): Promise<{ url: string }> {
  if (viewer.verified) throw new DomainError("already_verified");
  // Nobody whose age is in question gets to keep trying documents until one passes.
  if (viewer.status === "restricted") throw new DomainError("account_restricted");
  const provider = verificationProvider();
  if (!provider) throw new DomainError("provider_unavailable");
  const reference = randomToken();
  const id = await asSystem(async (tx) => {
    const waiting = await tx
      .selectFrom("verifications")
      .select("id")
      .where("user_id", "=", viewer.userId)
      .where("status", "=", "needs_review")
      .executeTakeFirst();
    if (waiting) return null;
    // A check that was started and abandoned is replaced, so there is only ever one in progress.
    await tx.deleteFrom("verifications").where("user_id", "=", viewer.userId).where("status", "=", "started").execute();
    const row = await tx
      .insertInto("verifications")
      .values({
        user_id: viewer.userId,
        provider: provider.name,
        provider_reference_hash: keyedHash(reference, "verification-reference"),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  });
  if (!id) throw new DomainError("verification_waiting");
  return provider.begin({ verificationId: id, reference, locale: viewer.locale, returnUrl: `${env().siteUrl}/home` });
}

export type VerificationState = "none" | "started" | "needs_review" | "verified" | "failed" | "expired";

export async function verificationState(viewer: Viewer): Promise<VerificationState> {
  if (viewer.verified) return "verified";
  const latest = await asMember(viewer.userId, (tx) =>
    tx
      .selectFrom("verifications")
      .select("status")
      .where("user_id", "=", viewer.userId)
      .orderBy("started_at", "desc")
      .executeTakeFirst(),
  );
  // A lapsed check reads "verified" in its row but no longer counts.
  if (latest?.status === "verified") return "expired";
  return latest?.status ?? "none";
}

/** Records the provider's answer. The caller must already have established that it is genuine. */
export async function recordOutcome(verificationId: string, outcome: VerificationOutcome): Promise<void> {
  await asSystem(async (tx) => {
    const check = await tx
      .selectFrom("verifications")
      .select(["user_id", "status"])
      .where("id", "=", verificationId)
      .forUpdate()
      .executeTakeFirst();
    // Providers repeat their messages. Only the first answer counts.
    if (!check || check.status !== "started") return;

    const status = !outcome.over18 ? "failed" : outcome.photoMatched === true ? "verified" : "needs_review";
    const days = Number(await call<string>(tx, sql`app.setting('verification_valid_days') #>> '{}'`));
    await tx
      .updateTable("verifications")
      .set({
        status,
        over_18: outcome.over18,
        photo_matched: outcome.photoMatched,
        failure_code: outcome.failureCode ?? null,
        decided_at: status === "needs_review" ? null : new Date(),
        expires_at: status === "verified" ? new Date(Date.now() + days * 864e5) : null,
      })
      .where("id", "=", verificationId)
      .execute();

    // The page they come back to says that the account is limited. "Try again" would be the wrong thing to write.
    if (!outcome.over18) return stopPossibleMinor(tx, check.user_id);
    if (status === "needs_review") return;
    await announceOutcome(tx, check.user_id, status === "verified");
  });
}

/** Tells the member, inside the app and by email. Also used when a person has decided. */
export async function announceOutcome(tx: Tx, userId: string, approved: boolean): Promise<void> {
  const account = await tx.selectFrom("accounts").select("locale").where("id", "=", userId).executeTakeFirstOrThrow();
  await call(tx, sql`app.notify(${userId}::uuid, 'verification', null, null, ${JSON.stringify({ approved })}::jsonb)`);
  await queueEmail(tx, {
    template: "verification_result",
    userId,
    locale: account.locale as Locale,
    data: { variant: approved ? "verified" : "failed", path: approved ? "/home" : "/welcome/verify" },
  });
  afterCommit(() => publish({ topic: userTopic(userId), event: "notification", payload: { kind: "verification" } }));
}

/** Somebody the provider says is under 18 is out of reach at once, and a person takes it from there. */
async function stopPossibleMinor(tx: Tx, userId: string): Promise<void> {
  await tx.updateTable("accounts").set({ held_since: new Date() }).where("id", "=", userId).execute();
  await call(tx, sql`app.settle_account(${userId}::uuid)`);
  await raiseSignal(tx, { userId, kind: "possible_minor", score: 100, detail: { source: "identity_check" } });
  await openCase(tx, { subjectId: userId, category: "underage", details: "The identity check reported an age under 18." });
}
