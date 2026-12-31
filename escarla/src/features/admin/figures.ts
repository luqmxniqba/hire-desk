import "server-only";
import { asStaff } from "@/server/db";
import type { Viewer } from "@/server/viewer";
import { regionalFormat } from "@/i18n/format";
import type { FigureProps } from "./figure";

type Daily = {
  day: string; active: number; monthly: number; started: number; completed: number; checks: number; passed: number; reports: number;
};
type Monthly = {
  month: string; revenue: number; paying: number; joined: number; left: number; onboarded: number; spend: number;
  retained: number | null; opened: number; closed: number; response: number | null; resolution: number | null; onTime: number | null;
};
export type Figures = { daily: Daily[]; monthly: Monthly[]; range: number; sample: boolean };

/** Totals only: nothing read here can be traced to a member. */
export async function readFigures(viewer: Viewer, range: number): Promise<Figures> {
  return asStaff(viewer.userId, async (tx) => {
    const daily = await tx.selectFrom("metrics_daily").selectAll().orderBy("day", "desc").limit(Math.max(range + 7, 74)).execute();
    const monthly = await tx.selectFrom("metrics_monthly").selectAll().orderBy("month", "desc").limit(13).execute();
    return {
      range,
      sample: daily.some((row) => row.is_demo) || monthly.some((row) => row.is_demo),
      daily: daily.reverse().map((row) => ({
        day: row.day, active: row.daily_active, monthly: row.monthly_active, started: row.registrations_started, completed: row.registrations_completed,
        checks: row.verifications_started, passed: row.verifications_passed, reports: row.reports,
      })),
      monthly: monthly.reverse().map((row) => ({
        month: row.month, revenue: Number(row.recurring_revenue_minor), paying: row.paying_members, joined: row.new_paying_members, left: row.churned_members,
        onboarded: row.onboarded_members, spend: Number(row.marketing_spend_minor), retained: row.retained_after_30_days === null ? null : Number(row.retained_after_30_days),
        opened: row.cases_opened, closed: row.cases_closed, response: row.first_response_minutes, resolution: row.resolution_minutes,
        onTime: row.first_response_on_time === null ? null : Number(row.first_response_on_time),
      })),
    };
  });
}

const share = (part: number, whole: number) => (whole > 0 ? part / whole : null);
const total = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((sum, row) => sum + pick(row), 0);
const average = (values: (number | null)[]) => {
  const known = values.filter((value): value is number => value !== null);
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
};
const hours = (minutes: number | null) => (minutes === null ? null : minutes / 60);

/** Rates by month. Each compares things that happened in the same month, except churn. */
export function rates(monthly: Monthly[]) {
  const perMember = monthly.map((row) => share(row.revenue, row.paying));
  // Those who left, out of those who were paying when the month began.
  const churn = monthly.map((row, index) => (index === 0 ? null : share(row.left, monthly[index - 1]!.paying)));
  return {
    perMember,
    churn,
    conversion: monthly.map((row) => share(row.joined, row.onboarded)),
    acquisition: monthly.map((row) => share(row.spend, row.joined)),
    // Three months of churn, because one quiet month would double the answer.
    lifetime: monthly.map((_, index) => {
      const leaving = average(churn.slice(Math.max(0, index - 2), index + 1));
      const each = perMember[index] ?? null;
      return leaving && each !== null ? each / leaving : null;
    }),
  };
}

/** A rate over the seven days up to each day, which evens out weekends. */
export function rolling(daily: Daily[], part: (row: Daily) => number, whole: (row: Daily) => number): (number | null)[] {
  return daily.map((_, index) => {
    const week = daily.slice(Math.max(0, index - 6), index + 1);
    return share(total(week, part), total(week, whole));
  });
}

export type Headline = FigureProps & { key: string };

export function headlines({ daily, monthly }: Figures): Headline[] {
  const format = regionalFormat("en");
  const recent = daily.slice(-30);
  const earlier = daily.slice(-60, -30);
  const week = daily.slice(-7);
  const weekBefore = daily.slice(-14, -7);
  const { perMember, churn, conversion, acquisition, lifetime } = rates(monthly);
  // The month in progress is only part of the story, so anything counted by month uses the last full one.
  const full = monthly.length - 2;
  const nameOf = (index: number) => (monthly[index] ? format.dateTime(new Date(`${monthly[index].month}T12:00:00Z`), { month: "long" }) : "the month before");
  const by = (values: (number | null)[]) => ({ value: values[full] ?? null, before: values[full - 1] ?? null, than: nameOf(full - 1), trend: values.slice(0, full + 1) });
  const latest = (values: (number | null)[]) => ({ value: values.at(-1) ?? null, before: values.at(-2) ?? null, than: `at the end of ${nameOf(monthly.length - 2)}`, trend: values });
  const month = nameOf(full);
  return [
    { key: "monthly", label: "Monthly active members", measure: "count", rise: "good", value: daily.at(-1)?.monthly ?? null, before: daily.at(-31)?.monthly ?? null, than: "30 days before", trend: recent.map((row) => row.monthly) },
    { key: "daily", label: "Daily active members, weekly average", measure: "count", rise: "good", value: average(week.map((row) => row.active)), before: average(weekBefore.map((row) => row.active)), than: "the week before", trend: recent.map((row) => row.active) },
    { key: "completion", label: "Registrations completed, 30 days", measure: "percent", rise: "good", value: share(total(recent, (r) => r.completed), total(recent, (r) => r.started)), before: share(total(earlier, (r) => r.completed), total(earlier, (r) => r.started)), than: "the 30 days before", trend: rolling(daily, (r) => r.completed, (r) => r.started).slice(-30) },
    { key: "verification", label: "Identity checks passed, 30 days", measure: "percent", rise: "good", value: share(total(recent, (r) => r.passed), total(recent, (r) => r.checks)), before: share(total(earlier, (r) => r.passed), total(earlier, (r) => r.checks)), than: "the 30 days before", trend: rolling(daily, (r) => r.passed, (r) => r.checks).slice(-30) },
    { key: "revenue", label: "Monthly recurring revenue", measure: "money", rise: "good", ...latest(monthly.map((row) => row.revenue)) },
    { key: "each", label: "Average revenue per paying member", measure: "money", rise: "good", ...latest(perMember) },
    { key: "conversion", label: `Became paying members, ${month}`, measure: "percent", rise: "good", ...by(conversion) },
    { key: "churn", label: `Paying members who left, ${month}`, measure: "percent", rise: "bad", ...by(churn) },
    { key: "acquisition", label: `Cost of each new paying member, ${month}`, measure: "money", rise: "bad", ...by(acquisition) },
    { key: "lifetime", label: `Lifetime value, ${month}`, measure: "money", rise: "good", ...by(lifetime) },
    { key: "retention", label: `Still here after 30 days, ${month}`, measure: "percent", rise: "good", ...by(monthly.map((row) => row.retained)) },
    { key: "response", label: `First response to a report, ${month}`, measure: "hours", rise: "bad", ...by(monthly.map((row) => hours(row.response))) },
  ];
}
