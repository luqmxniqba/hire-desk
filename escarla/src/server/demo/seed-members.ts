import "server-only";
import { sql } from "kysely";
import { hashPassword } from "@/server/auth/password";
import type { Tx } from "@/server/db";
import peopleImages from "../../../demo/people/manifest.json";
import scenesImages from "../../../demo/scenes/manifest.json";
import { billingClock } from "@/server/billing/clock";
import { keyedHash } from "@/server/crypto";
import { demoId, demoPublicId, sequence } from "./ids";
import { demoPassword } from "./password";
import { people, type Person } from "./people";
import { extras, staff, type Extra } from "./scenes";

type ImageFacts = { width: number; height: number; veil: string; contentHash: string; perceptualHash: string };
const portraits = peopleImages as Record<string, ImageFacts>;
const scenes = scenesImages as Record<string, ImageFacts>;

const hour = 3_600_000;
export const hoursAgo = (hours: number) => new Date(Date.now() - hours * hour);
export const daysAgo = (days: number) => hoursAgo(days * 24);

/** Which scene stands in for a portrait on the accounts used only by the safety examples. */
const extraScenes: Record<string, string> = {
  victor: "lobby", jordan: "coast", vivienne: "curtain", oliver: "arches", beatrix: "key", grant: "rail",
};

export const sceneImage = (name: string) => ({ key: `demo/scenes/${name}`, facts: scenes[name]! });

function birthDate(age: number, key: string): string {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - age);
  date.setUTCDate(date.getUTCDate() - 20 - Math.floor(sequence(`birthday:${key}`)() * 300));
  return date.toISOString().slice(0, 10);
}

type Account = {
  key: string;
  joinedDaysAgo: number;
  activeHoursAgo: number;
  locale: "en" | "es";
  status: "active" | "restricted" | "suspended" | "banned" | "onboarding";
};

export async function seedMembers(tx: Tx): Promise<void> {
  const accounts: Account[] = [
    ...people.map((p): Account => ({ ...p, locale: "en", status: "active" })),
    ...extras.map((e): Account => ({ ...e, activeHoursAgo: 12, locale: "en" })),
    ...staff.map((s): Account => ({ key: s.key, joinedDaysAgo: 400, activeHoursAgo: 3, locale: "en", status: "onboarding" })),
  ];
  await tx
    .insertInto("auth.users")
    .values(
      accounts.map((a) => ({
        id: demoId(a.key),
        // .example is reserved for documentation, so these can never be anybody's address.
        email: `${a.key}@demo.escarla.example`,
        email_confirmed_at: daysAgo(a.joinedDaysAgo),
        last_sign_in_at: hoursAgo(a.activeHoursAgo),
        created_at: daysAgo(a.joinedDaysAgo),
      })),
    )
    .execute();
  // Where the local sign-in service is in use, the fictional accounts can be signed in to like any other.
  const { rows: signIn } = await sql<{ local: boolean }>`select to_regclass('auth_local.credentials') is not null as local`.execute(tx);
  if (signIn[0]?.local) {
    const password_hash = await hashPassword(demoPassword);
    await tx.insertInto("auth_local.credentials").values(accounts.map((a) => ({ user_id: demoId(a.key), password_hash }))).execute();
  }
  const channels = ["search", "press", "recommendation", "social", "partnership"];
  await tx
    .insertInto("accounts")
    .values(
      accounts.map((a, index) => ({
        id: demoId(a.key),
        status: a.status,
        onboarding_step: a.status === "onboarding" ? "about" : "done",
        locale: a.locale,
        acquisition_channel: a.status === "onboarding" ? null : channels[index % channels.length]!,
        suspended_until: a.status === "suspended" ? daysAgo(-25) : null,
        onboarded_at: a.status === "onboarding" ? null : daysAgo(a.joinedDaysAgo - 0.02),
        last_active_at: hoursAgo(a.activeHoursAgo),
        created_at: daysAgo(a.joinedDaysAgo),
      })),
    )
    .execute();
  const members = accounts.filter((a) => a.status !== "onboarding");

  const everyone: (Person | Extra)[] = [...people, ...extras];
  await tx
    .insertInto("member_private")
    .values(
      everyone.map((p) => ({
        user_id: demoId(p.key),
        birth_date: birthDate(p.age, p.key),
        birth_date_confirmed_at: daysAgo(p.joinedDaysAgo),
      })),
    )
    .execute();
  await tx
    .insertInto("profiles")
    .values([
      ...people.map((p) => ({
        user_id: demoId(p.key),
        public_id: demoPublicId(p.key),
        display_name: p.name,
        gender: p.gender,
        gender_detail: p.genderDetail ?? null,
        pronouns: p.pronouns ?? null,
        area_id: p.area,
        headline: p.headline,
        introduction: p.introduction,
        occupation: p.occupation,
        intentions: p.intentions as string[],
        pace: p.pace,
        interests: p.interests as string[],
        languages: p.languages as string[],
        lifestyle: JSON.stringify(p.lifestyle),
        field_audience: JSON.stringify(p.fields ?? {}),
        tone: p.tone ?? "ivory",
        published_at: daysAgo(p.joinedDaysAgo),
        created_at: daysAgo(p.joinedDaysAgo),
      })),
      ...extras.map((e) => ({
        user_id: demoId(e.key),
        public_id: demoPublicId(e.key),
        display_name: e.name,
        gender: e.gender,
        gender_detail: null,
        pronouns: null,
        area_id: e.area,
        headline: e.headline,
        introduction: e.introduction,
        occupation: e.occupation,
        intentions: ["open_to_see"],
        pace: "steady",
        interests: ["city_breaks"],
        languages: ["en"],
        lifestyle: "{}",
        field_audience: "{}",
        tone: "ivory",
        published_at: daysAgo(e.joinedDaysAgo),
        created_at: daysAgo(e.joinedDaysAgo),
      })),
    ])
    .execute();
  await tx
    .insertInto("profile_prompts")
    .values(
      people.flatMap((p) =>
        p.prompts.map(([prompt, answer], position) => ({ user_id: demoId(p.key), prompt, answer, position })),
      ),
    )
    .execute();
  await tx
    .insertInto("dating_preferences")
    .values([
      ...people.map((p) => ({
        user_id: demoId(p.key), seeking: p.seeking as string[], age_min: p.ages[0], age_max: p.ages[1],
      })),
      ...extras.map((e) => ({
        user_id: demoId(e.key), seeking: [e.gender === "man" ? "woman" : "man"], age_min: 25, age_max: 70,
      })),
    ])
    .execute();
  await tx
    .insertInto("privacy_settings")
    .values(
      accounts.map((a) => {
        const choices = people.find((p) => p.key === a.key)?.privacy;
        return {
          user_id: demoId(a.key),
          location_precision: choices?.precision ?? ("area" as const),
          show_distance: choices?.showDistance ?? false,
          show_recently_active: choices?.recentlyActive ?? false,
          read_receipts: choices?.readReceipts ?? false,
        };
      }),
    )
    .execute();
  await tx.insertInto("notification_settings").values(accounts.map((a) => ({ user_id: demoId(a.key) }))).execute();

  await seedMemberships(tx);
  await seedPhotos(tx);

  await tx
    .insertInto("verifications")
    .values(
      everyone.map((p) => {
        const waiting = "verification" in p && p.verification === "needs_review";
        const started = "verification" in p ? Math.min(p.joinedDaysAgo, 0.3 + p.joinedDaysAgo * 0.6) : p.joinedDaysAgo - 0.02;
        return {
          id: demoId(`verification:${p.key}`),
          user_id: demoId(p.key),
          status: waiting ? ("needs_review" as const) : ("verified" as const),
          provider: "simulated",
          provider_reference_hash: keyedHash(`demo:${p.key}`, "verification-reference"),
          over_18: true,
          photo_matched: waiting ? false : true,
          failure_code: waiting ? "photo_unclear" : null,
          started_at: daysAgo(started),
          decided_at: waiting ? null : daysAgo(started - 0.005),
          expires_at: waiting ? null : daysAgo(started - 730),
        };
      }),
    )
    .execute();
  await tx
    .insertInto("consents")
    .values(
      members.flatMap((a) =>
        (["terms", "privacy", "community", "sensitive_data"] as const).map((document) => ({
          user_id: demoId(a.key),
          document,
          version: "draft-1",
          granted: true,
          recorded_at: daysAgo(a.joinedDaysAgo),
        })),
      ),
    )
    .execute();
  const devices = ["Safari · iPhone", "Chrome · Windows", "Safari · Mac", "Chrome · Android"];
  await tx
    .insertInto("account_activity")
    .values(
      people.flatMap((p, index) => [
        { user_id: demoId(p.key), kind: "account_opened", device: devices[index % 4]!, occurred_at: daysAgo(p.joinedDaysAgo) },
        ...[9.3, 4.1, 1.2]
          .filter((day) => day < p.joinedDaysAgo)
          .map((day, visit) => ({
            user_id: demoId(p.key), kind: "signed_in", device: devices[(index + visit) % 4]!, occurred_at: daysAgo(day),
          })),
      ]),
    )
    .execute();
  const today = Date.now();
  await tx
    .insertInto("active_days")
    .values(
      members.flatMap((a) => {
        const chance = sequence(`active:${a.key}`);
        const days = Array.from({ length: Math.min(35, Math.floor(a.joinedDaysAgo) + 1) }, (_, back) => back);
        return days
          .filter((back) => back === Math.floor(a.activeHoursAgo / 24) || chance() < 0.55)
          .map((back) => ({ user_id: demoId(a.key), day: new Date(today - back * 864e5).toISOString().slice(0, 10) }));
      }),
    )
    .execute();
}

async function seedPhotos(tx: Tx) {
  await tx
    .insertInto("photos")
    .values([
      ...people.flatMap((p) =>
        p.photos.map((photo, position) => {
          const name = `${p.key}/${position + 1}`;
          const facts = portraits[name];
          if (!facts) throw new Error(`No portrait for ${name}. Run "npm run demo:images".`);
          return {
            id: demoId(`photo:${name}`),
            user_id: demoId(p.key),
            position,
            storage_key: `demo/people/${name}`,
            width: facts.width,
            height: facts.height,
            veil_data: facts.veil,
            alt_text: photo.alt,
            audience: photo.audience ?? ("everyone" as const),
            status: "approved" as const,
            content_hash: facts.contentHash,
            perceptual_hash: facts.perceptualHash,
            created_at: daysAgo(p.joinedDaysAgo),
          };
        }),
      ),
      ...extras.map((e) => {
        const scene = extraScenes[e.key];
        const facts = scene ? scenes[scene]! : portraits[`${e.key}/1`]!;
        return {
          id: demoId(`photo:${e.key}/1`),
          user_id: demoId(e.key),
          position: 0,
          storage_key: scene ? `demo/scenes/${scene}` : `demo/people/${e.key}/1`,
          width: facts.width,
          height: facts.height,
          veil_data: facts.veil,
          alt_text: e.alt,
          audience: "everyone" as const,
          status: e.photo,
          content_hash: facts.contentHash,
          perceptual_hash: facts.perceptualHash,
          created_at: daysAgo(e.joinedDaysAgo * 0.8),
        };
      }),
    ])
    .execute();
}

async function seedMemberships(tx: Tx) {
  const prices = await tx.selectFrom("plan_prices").selectAll().where("currency", "=", "GBP").execute();
  const subscribed = people.filter((p) => p.plan);
  const contracts = subscribed.map((p) => {
    const plan = p.plan!;
    const price = prices.find((row) => row.plan_slug === plan.slug && row.billing_interval === plan.interval)!;
    const startedAt = daysAgo(plan.daysAgo);
    const periods: { start: Date; end: Date }[] = [];
    for (let start = startedAt; start.getTime() < Date.now(); ) {
      const end = billingClock.advance(startedAt, plan.interval, periods.length + 1);
      periods.push({ start, end });
      start = end;
    }
    return { person: p, plan, price, startedAt, periods, current: periods.at(-1)! };
  });
  await tx
    .insertInto("subscriptions")
    .values(
      contracts.map(({ person, plan, price, startedAt, current, periods }) => ({
        id: demoId(`subscription:${person.key}`),
        user_id: demoId(person.key),
        plan_slug: plan.slug,
        price_id: price.id,
        status: "active" as const,
        provider: "simulated",
        provider_reference: `demo_sub_${person.key}`,
        started_at: startedAt,
        current_period_start: current.start,
        current_period_end: current.end,
        immediate_access_consent_at: startedAt,
        cooling_off_ends_at: billingClock.coolingOffEnd(startedAt, 14),
        renewal_cooling_off_ends_at:
          plan.interval === "year" && periods.length > 1 ? billingClock.coolingOffEnd(current.start, 14) : null,
        next_reminder_at: billingClock.nextReminder({ interval: plan.interval, startedAt, periodEnd: current.end }),
        created_at: startedAt,
      })),
    )
    .execute();
  await tx
    .insertInto("payments")
    .values(
      contracts
        .flatMap(({ person, plan, price, periods }) =>
          periods.map((period, index) => ({
            user_id: demoId(person.key),
            subscription_id: demoId(`subscription:${person.key}`),
            plan_slug: plan.slug,
            billing_interval: plan.interval,
            currency: "GBP",
            amount_minor: price.amount_minor,
            status: "succeeded" as const,
            provider: "simulated",
            provider_reference: `demo_pay_${person.key}_${index + 1}`,
            period_start: period.start,
            period_end: period.end,
            created_at: period.start,
          })),
        )
        .sort((a, b) => a.created_at.getTime() - b.created_at.getTime()),
    )
    .execute();
}
