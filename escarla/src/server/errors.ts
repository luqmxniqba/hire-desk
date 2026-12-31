/**
 * A refusal the member should read, identified by a stable key under "errors" in the message
 * catalogues. Anything else that goes wrong is a fault: logged, and shown only as "unexpected".
 */
export class DomainError extends Error {
  override name = "DomainError";
  constructor(
    readonly key: DomainErrorKey,
    readonly detail: string = "",
  ) {
    super(key);
  }
}

export const domainErrorKeys = [
  "signed_out",
  "not_permitted",
  "not_found",
  "onboarding_incomplete",
  "account_restricted",
  "account_unavailable",
  "verification_required",
  "member_unavailable",
  "membership_required",
  "like_limit",
  "already_matched",
  "conversation_closed",
  "too_many_messages",
  "awaiting_reply",
  "images_after_reply",
  "photo_limit",
  "appeal_exists",
  "reason_required",
  "case_closed",
  "case_needs_second_person",
  "case_needs_answer",
  "case_needs_safety_lead",
  "check_waiting",
  "check_out_of_reach",
  "appeal_needs_second_person",
  "retention_too_short",
  "standard_is_free",
  "cooling_off_is_a_right",
  "too_many_attempts",
  "underage",
  "invalid_credentials",
  "code_invalid",
  "code_expired",
  "code_unusable",
  "email_unconfirmed",
  "password_reused",
  "password_common",
  "photo_type",
  "photo_size",
  "photo_dimensions",
  "photo_unreadable",
  "picture_removed",
  "provider_unavailable",
  "promotion_invalid",
  "already_subscribed",
  "already_verified",
  "verification_waiting",
  "two_step_required",
  "two_step_again",
  "assistance_off",
  "translation_unavailable",
  "translation_failed",
  "translation_declined",
  "price_changed",
  "payment_declined",
  "cooling_off_over",
  "refund_waiting",
  "password_wrong",
  "invalid_request",
  "unexpected",
] as const;
export type DomainErrorKey = (typeof domainErrorKeys)[number];

const known = new Set<string>(domainErrorKeys);

type DatabaseFault = { code?: unknown; message?: unknown; detail?: unknown; hint?: unknown };

/** Turns a refusal raised inside the database (SQLSTATE ES000) into a DomainError. */
export function fromDatabase(error: unknown): unknown {
  if (typeof error !== "object" || error === null) return error;
  const { code, message, detail, hint } = error as DatabaseFault;
  if (code === "ES000" && typeof message === "string" && known.has(message)) {
    return new DomainError(message as DomainErrorKey, typeof detail === "string" ? detail : "");
  }
  if (code === "23514" && hint === "underage") return new DomainError("underage");
  return error;
}
