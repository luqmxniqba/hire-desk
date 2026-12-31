import "server-only";
import type { Locale } from "@/i18n/config";
import type { AccountStatus } from "@/server/db/types.generated";
import { keyedHash, randomToken } from "@/server/crypto";
import { afterCommit, asMember, asSystem, call, sql, type Tx } from "@/server/db";
import { queueEmail } from "@/server/email";
import { env } from "@/server/env";
import { DomainError } from "@/server/errors";
import { publish, userTopic } from "@/server/realtime";
import { alertTeam } from "@/server/safety/alert";
import { holdAccount, openCase } from "@/server/safety/cases";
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
  const provider = verificationProvider();
  if (!provider) throw new DomainError("provider_unavailable");
  const reference = randomToken();
  const id = await asSystem(async (tx) => {
    await holdAccount(tx, viewer.userId);
    const standing = await tx
      .selectFrom("verifications")
      .select(["status", "asked_by", "case_id"])
      .where("user_id", "=", viewer.userId)
      .where("status", "in", ["requested", "needs_review"])
      .execute();
    if (standing.some(({ status }) => status === "needs_review")) throw new DomainError("verification_waiting");
    const asked = standing.find(({ status }) => status === "requested");
    // Nobody whose age is in question gets to keep trying documents until one passes. They have the
    // one check the team asked them for.
    if (viewer.status === "restricted" && !asked) throw new DomainError("account_restricted");
    // A check that was started and abandoned is replaced, so there is only ever one in progress. What
    // the team asked for stands until there is an answer.
    await tx.deleteFrom("verifications").where("user_id", "=", viewer.userId).where("status", "=", "started").execute();
    const row = await tx
      .insertInto("verifications")
      .values({
        user_id: viewer.userId,
        provider: provider.name,
        provider_reference_hash: keyedHash(reference, "verification-reference"),
        asked_by: asked?.asked_by ?? null,
        case_id: asked?.case_id ?? null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  });
  return provider.begin({ verificationId: id, reference, locale: viewer.locale, returnUrl: `${env().siteUrl}/home` });
}

/** "requested" when the safety team has asked for one and is waiting for the answer. */
export type VerificationState = "none" | "requested" | "started" | "needs_review" | "verified" | "failed" | "expired";

export async function verificationState(viewer: Viewer): Promise<VerificationState> {
  if (viewer.verified) return "verified";
  const latest = await asMember(viewer.userId, (tx) =>
    tx
      .selectFrom("verifications")
      .select("status")
      .where("user_id", "=", viewer.userId)
      .orderBy(sql`status = 'requested'`, "desc")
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
    const about = await tx.selectFrom("verifications").select("user_id").where("id", "=", verificationId).executeTakeFirst();
    if (!about) return;
    await holdAccount(tx, about.user_id);
    const check = await tx
      .selectFrom("verifications")
      .select(["user_id", "status", "case_id"])
      .where("id", "=", verificationId)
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
    // They've done what they were asked, whatever the answer.
    await tx.deleteFrom("verifications").where("user_id", "=", check.user_id).where("status", "=", "requested").execute();
    if (check.case_id) {
      await tx.insertInto("case_events").values({ case_id: check.case_id, kind: "check_answered", body: inWords(outcome) }).execute();
      await alertTeam(tx, check.case_id, "replied");
    }

    // The page they come back to says that the account is limited. "Try again" would be the wrong thing to write.
    if (!outcome.over18) return stopPossibleMinor(tx, check.user_id);
    if (status === "needs_review") return;
    await announceOutcome(tx, check.user_id, status === "verified");
  });
}

/** The provider's answer as colleagues read it in the case. */
function inWords({ over18, photoMatched }: VerificationOutcome): string {
  if (!over18) return "The document gives an age under 18.";
  if (photoMatched) return "Over 18, and the live picture matched the document.";
  return `Over 18, but the live picture ${photoMatched === null ? "was too unclear to compare" : "didn’t match the document"}. Somebody has to decide it under Identity checks.`;
}

/** Which letter follows an answer. Passing doesn't open an account that is limited: a person does, when the case is settled. */
export function outcomeLetter(approved: boolean, status: AccountStatus): { variant: string; path: string } {
  if (!approved) return { variant: "failed", path: "/welcome/verify" };
  return status === "restricted" ? { variant: "limited", path: "/account/status" } : { variant: "verified", path: "/home" };
}

/** Tells the member, inside the app and by email. */
async function announceOutcome(tx: Tx, userId: string, approved: boolean): Promise<void> {
  const account = await tx.selectFrom("accounts").select(["locale", "status"]).where("id", "=", userId).executeTakeFirstOrThrow();
  await call(tx, sql`app.notify(${userId}::uuid, 'verification', null, null, ${JSON.stringify({ approved })}::jsonb)`);
  await queueEmail(tx, {
    template: "verification_result",
    userId,
    locale: account.locale as Locale,
    data: outcomeLetter(approved, account.status),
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
