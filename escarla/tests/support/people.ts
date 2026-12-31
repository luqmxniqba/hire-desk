import { randomUUID } from "node:crypto";
import { asMember, asStaff, asSystem, call, database, rowsOf, sql, type Tx } from "@/server/db";
import type { AccountStatus, StaffRole } from "@/server/db/types.generated";
import { demoId } from "@/server/demo/ids";
import { DomainError } from "@/server/errors";
import { seal } from "@/server/crypto";
import { billingClock } from "@/server/billing/clock";

/** A sample person or colleague, by the key they have in src/server/demo. */
export const sample = (key: string) => demoId(key);
export const colleague = {
  owner: demoId("staff-owner"),
  safety_lead: demoId("staff-safety"),
  moderator: demoId("staff-moderator"),
  support: demoId("staff-support"),
  finance: demoId("staff-finance"),
  analyst: demoId("staff-analyst"),
} satisfies Record<StaffRole, string>;

type Options = {
  name?: string;
  gender?: "woman" | "man" | "non_binary";
  seeking?: string[];
  area?: string;
  verified?: boolean;
  onboarded?: boolean;
  plan?: "premium" | "elite";
  photographs?: number;
  born?: string;
};

let made = 0;

/**
 * Sign-in details belong to Supabase, which keeps them out of the application's reach. The tests
 * write and read them as the owner of the database instead.
 */
export async function signIns<T = Record<string, unknown>>(query: ReturnType<typeof sql>): Promise<T[]> {
  return (await query.execute(await database())).rows as T[];
}

/** Somebody new, with a finished profile, one approved photograph and a passed identity check. */
export async function newMember(options: Options = {}): Promise<string> {
  const id = randomUUID();
  const { gender = "woman", verified = true, onboarded = true, photographs = 1 } = options;
  made += 1;
  await signIns(sql`insert into auth.users (id, email, email_confirmed_at) values (${id}::uuid, ${`test-${made}-${id.slice(0, 8)}@example.test`}, now())`);
  await asSystem(async (tx) => {
    await tx.insertInto("accounts").values({ id, onboarded_at: onboarded ? new Date() : null, onboarding_step: onboarded ? "done" : "about" }).execute();
    await tx.insertInto("privacy_settings").values({ user_id: id }).execute();
    await tx.insertInto("notification_settings").values({ user_id: id }).execute();
    if (onboarded) {
      await tx.insertInto("member_private").values({ user_id: id, birth_date: options.born ?? "1988-05-14", birth_date_confirmed_at: new Date() }).execute();
      await tx
        .insertInto("profiles")
        .values({
          user_id: id, display_name: options.name ?? `Person ${made}`, gender, area_id: options.area ?? "london",
          intentions: ["open_to_see"], interests: ["city_breaks"], languages: ["en"], published_at: new Date(),
        })
        .execute();
      await tx
        .insertInto("dating_preferences")
        .values({ user_id: id, seeking: options.seeking ?? (gender === "woman" ? ["man"] : ["woman"]), age_min: 18, age_max: 99 })
        .execute();
      for (let position = 0; position < photographs; position += 1) await newPhotograph(id, { position }, tx);
    }
    if (verified) {
      await tx
        .insertInto("verifications")
        .values({
          user_id: id, status: "verified", provider: "simulated", provider_reference_hash: randomUUID(), over_18: true, photo_matched: true,
          decided_at: new Date(), expires_at: new Date(Date.now() + 700 * 864e5),
        })
        .execute();
    }
    await call(tx, sql`app.settle_account(${id}::uuid)`);
    if (options.plan) await givePlan(id, options.plan, tx);
  });
  return id;
}

/** What a picture looks like to the comparison that finds copies: the file itself, and 64 bits for what it shows. */
export type Look = { content?: string; bits?: string };
type PhotoOptions = Look & { position?: number; audience?: "everyone" | "connections" | "hidden"; status?: "pending" | "approved" | "rejected" };

export async function newPhotograph(userId: string, options: PhotoOptions = {}, open?: Tx): Promise<string> {
  const add = async (tx: Tx) =>
    (
      await tx
        .insertInto("photos")
        .values({
          user_id: userId, position: options.position ?? 0, storage_key: `test/${randomUUID()}`, width: 1200, height: 1500,
          alt_text: "A photograph", audience: options.audience ?? "everyone", status: options.status ?? "approved",
          content_hash: options.content ?? randomUUID(), perceptual_hash: options.bits ?? null,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  return open ? add(open) : asSystem(add);
}

/** A paid membership without going through an order. The billing tests use the real thing. */
export async function givePlan(userId: string, plan: "premium" | "elite", open?: Tx): Promise<void> {
  const add = async (tx: Tx) => {
    const price = await tx
      .selectFrom("plan_prices").select("id").where("plan_slug", "=", plan).where("billing_interval", "=", "month").where("currency", "=", "GBP")
      .where("active", "=", true).executeTakeFirstOrThrow();
    const now = new Date();
    await tx
      .insertInto("subscriptions")
      .values({
        user_id: userId, plan_slug: plan, price_id: price.id, status: "active", provider: "simulated", provider_reference: randomUUID(),
        started_at: now, current_period_start: now, current_period_end: billingClock.advance(now, "month", 1), immediate_access_consent_at: now,
        cooling_off_ends_at: billingClock.coolingOffEnd(now, 14),
      })
      .execute();
  };
  await (open ? add(open) : asSystem(add));
}

export async function newColleague(role: StaffRole): Promise<string> {
  const id = await newMember({ onboarded: false, verified: false });
  await asSystem((tx) => tx.insertInto("staff").values({ user_id: id, role, display_name: `${role} ${made}`, created_by: colleague.owner }).execute());
  return id;
}

export const like = (from: string, to: string, note: string | null = null) =>
  asMember(from, async (tx) => (await rowsOf<{ matched: boolean; conversation_id: string | null }>(tx, sql`app.send_like(${to}::uuid, ${note})`))[0]!);

/** Two people who have chosen each other. Returns their conversation. */
export async function connect(one: string, other: string): Promise<string> {
  await like(one, other);
  const { conversation_id } = await like(other, one);
  if (!conversation_id) throw new Error("Those two did not match");
  return conversation_id;
}

type Sent = { message_id: string; recipient_id: string; state: "delivered" | "held" | "removed"; created_at: Date };
type SendOptions = Look & { kind?: "text" | "image"; state?: "delivered" | "held"; client?: string; once?: boolean };

export const write = (from: string, conversation: string, text = "Hello", options: SendOptions = {}) =>
  asMember(from, async (tx) => {
    const { kind = "text", state = "delivered", client = randomUUID() } = options;
    const attachment = kind === "image"
      ? JSON.stringify({
          storage_key: `test/${randomUUID()}`, width: 800, height: 600, veil_data: "", view_once: options.once ?? false,
          content_hash: options.content ?? randomUUID(), ...(options.bits ? { perceptual_hash: options.bits } : {}),
        })
      : null;
    return (await rowsOf<Sent>(tx, sql`app.send_message(${conversation}::uuid, ${client}::uuid, ${kind}::app.message_kind,
      ${seal(text, "message", conversation)}, ${state}::app.message_state, null, ${attachment}::jsonb, null)`))[0]!;
  });

type ReportOptions = {
  category?: string; details?: string; source?: string; message?: string; photo?: string; evidence?: string; block?: boolean;
  /** For an intimate picture: whoever reports it says they're in it, or act for somebody who is. */
  pictured?: "self" | "represented";
};

/** Reports somebody and returns the case it went to. */
export async function report(from: string, about: string, options: ReportOptions = {}): Promise<string> {
  const reference = await asMember(from, (tx) =>
    call<string>(tx, sql`app.submit_report(${about}::uuid, ${options.category ?? "harassment"}::app.report_category, ${options.details ?? "What happened"},
      ${options.source ?? "profile"}, ${options.message ?? null}::uuid, ${options.photo ?? null}::uuid, ${options.evidence ?? null}, ${options.block ?? false}, ${options.pictured ?? null})`),
  );
  return asSystem(async (tx) => (await tx.selectFrom("moderation_cases").select("id").where("reference", "=", reference).executeTakeFirstOrThrow()).id);
}

type Decision = { kind: "warning" | "restriction" | "suspension" | "ban" | "reinstatement"; days?: number; caseId?: string; by?: string };

export const decide = (about: string, { kind, days, caseId, by = colleague.safety_lead }: Decision) =>
  asStaff(by, (tx) =>
    call<string>(tx, sql`app.enforce(${about}::uuid, ${kind}::app.enforcement_kind, 'harassment'::app.report_category, 'What they will read',
      'A reason for colleagues', ${caseId ?? null}::uuid, ${days ?? null}::integer)`),
  );

export const standingOf = (userId: string) =>
  asSystem(async (tx) => (await tx.selectFrom("accounts").select("status").where("id", "=", userId).executeTakeFirst())?.status as AccountStatus | undefined);

/** The key of the refusal, or what happened instead. */
export async function refusal(attempt: Promise<unknown>): Promise<string> {
  try {
    await attempt;
    return "allowed";
  } catch (error) {
    if (error instanceof DomainError) return error.key;
    const code = (error as { code?: string }).code;
    if (code === "42501") return "no_privilege";
    throw error;
  }
}
