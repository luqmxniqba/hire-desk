import type { Metadata } from "next";
import { Notice } from "@/components/ui/notice";
import { Chart } from "@/features/admin/chart";
import { intervals, paymentStatuses, planNames } from "@/features/admin/labels";
import { Member, Pages, PageTitle, Section, State, Table, Views } from "@/features/admin/ui";
import { count, day, money } from "@/features/admin/words";
import type { Plan } from "@/lib/vocabulary";
import { paymentProvider } from "@/server/billing/provider";
import { asStaff, call, sql } from "@/server/db";
import type { PaymentStatus } from "@/server/db/types.generated";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Memberships" };

const size = 25;
const views: Record<string, { label: string; statuses: PaymentStatus[] | null }> = {
  all: { label: "All payments", statuses: null },
  failed: { label: "Failed", statuses: ["failed"] },
  refunded: { label: "Refunded", statuses: ["refunded", "partially_refunded"] },
};

export default async function MembershipsPage({ searchParams }: PageProps<"/admin/memberships">) {
  const viewer = await requireStaff("billing.read");
  const params = await searchParams;
  const view = typeof params.view === "string" && params.view in views ? params.view : "all";
  const page = Math.max(1, Number(params.page) || 1);
  const { recurring, plans, soon, taken, payments } = await asStaff(viewer.userId, async (tx) => {
    let list = tx
      .selectFrom("payments as pay")
      .leftJoin("profiles as p", "p.user_id", "pay.user_id")
      .select(["pay.id", "pay.invoice_number", "pay.user_id", "pay.plan_slug", "pay.billing_interval", "pay.currency", "pay.amount_minor", "pay.refunded_minor", "pay.status", "pay.created_at", "p.display_name"])
      .orderBy("pay.created_at", "desc")
      .limit(size + 1)
      .offset((page - 1) * size);
    const { statuses } = views[view]!;
    if (statuses) list = list.where("pay.status", "in", statuses);
    return {
      recurring: Number(await call<number>(tx, sql`app.current_mrr_minor()`)),
      plans: await tx
        .selectFrom("subscriptions as s")
        .innerJoin("plan_prices as pp", "pp.id", "s.price_id")
        .select(({ fn }) => [
          "s.plan_slug", "pp.billing_interval",
          fn.countAll<number>().filterWhere("s.status", "=", "active").as("active"),
          fn.countAll<number>().filterWhere("s.status", "=", "cancelling").as("ending"),
          fn.countAll<number>().filterWhere("s.status", "=", "past_due").as("failing"),
        ])
        .where("s.status", "<>", "ended")
        .groupBy(["s.plan_slug", "pp.billing_interval"])
        .orderBy("s.plan_slug", "desc")
        .orderBy("pp.billing_interval")
        .execute(),
      soon: await tx
        .selectFrom("subscriptions as s")
        .innerJoin("plan_prices as pp", "pp.id", "s.price_id")
        .select(({ fn }) => [fn.countAll<number>().as("n"), sql<number>`round(sum(app.in_pounds(pp.amount_minor, pp.currency)))`.as("total")])
        .where("s.status", "=", "active")
        .where("s.current_period_end", "<=", sql<Date>`now() + interval '30 days'`)
        .executeTakeFirstOrThrow(),
      // What was received less what went back, by the month it was received in.
      taken: await tx
        .selectFrom("payments")
        .select([sql<string>`to_char(date_trunc('month', created_at), 'YYYY-MM-DD')`.as("month"), sql<number>`round(sum(app.in_pounds(amount_minor - refunded_minor, currency)))`.as("total")])
        .where("status", "<>", "failed")
        .where("created_at", ">", sql<Date>`date_trunc('month', now()) - interval '11 months'`)
        .groupBy(sql`1`)
        .execute(),
      payments: await list.execute(),
    };
  });
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, index) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + index, 1)).toISOString().slice(0, 10));
  const byMonth = new Map(taken.map((row) => [row.month, Number(row.total)]));
  const named = canStaff(viewer, "members.read");
  const provider = paymentProvider();
  const address = (to: number) => `/admin/memberships?${new URLSearchParams({ ...(view !== "all" ? { view } : {}), page: String(to) })}`;
  return (
    <>
      <PageTitle title="Memberships">What members have agreed to pay, and what has been received.</PageTitle>
      {!provider || provider.simulated ? (
        <Notice tone="caution" className="mb-10" title={provider ? "Payments are simulated" : "No payment provider is connected"}>
          {provider ? "No card has been charged and no money has moved. These records show how it would look." : "Nobody can start a paid membership until one is. See “Payments” in the deployment guide."}
        </Notice>
      ) : null}
      <div className="grid gap-x-12 gap-y-14 xl:grid-cols-2">
        <Section title="Live memberships">
          <Table
            label="Live memberships by plan"
            stack={false}
            empty="Nobody has a paid membership yet."
            columns={[{ label: "Plan" }, { label: "Active", end: true }, { label: "Ending", end: true }, { label: "Payment failed", end: true }]}
            rows={plans.map((row) => ({
              key: `${row.plan_slug}-${row.billing_interval}`,
              cells: [`${planNames[row.plan_slug as Plan]}, ${intervals[row.billing_interval].toLowerCase()}`, count(Number(row.active)), count(Number(row.ending)), count(Number(row.failing))],
            }))}
          />
          <dl className="mt-7 grid grid-cols-2 gap-6">
            <div>
              <dt className="type-small text-muted">Recurring revenue each month</dt>
              <dd className="mt-1 text-[1.75rem] font-medium leading-tight tracking-tight">{money(recurring)}</dd>
            </div>
            <div>
              <dt className="type-small text-muted">Renewing in the next 30 days</dt>
              <dd className="mt-1 text-[1.75rem] font-medium leading-tight tracking-tight">{count(Number(soon.n))}</dd>
              <dd className="type-small text-muted">Worth up to {money(Number(soon.total ?? 0))}</dd>
            </div>
          </dl>
        </Section>
        <Section title="Received">
          <Chart title="Payments less refunds" note="In pounds, by the month each payment was made. Euros at the rate set for them" period="month" measure="money" form="columns" labels={months} series={[{ name: "Received", values: months.map((month) => byMonth.get(month) ?? 0) }]} />
        </Section>
      </div>
      <Section title="Payments" className="mt-16">
        <Views label="Payments" items={Object.entries(views).map(([key, { label }]) => ({ href: key === "all" ? "/admin/memberships" : `/admin/memberships?view=${key}`, label, current: key === view }))} />
        <Table
          label="Payments"
          empty="No payments here."
          columns={[{ label: "Invoice" }, { label: "Member" }, { label: "For" }, { label: "State" }, { label: "Date" }, { label: "Amount", end: true }]}
          rows={payments.slice(0, size).map((row) => ({
            key: row.id,
            cells: [
              <span key="i" className="figures-tabular whitespace-nowrap">{row.invoice_number}</span>,
              <Member key="m" id={row.user_id} name={named ? row.display_name : undefined} link={named} />,
              `${planNames[row.plan_slug as Plan] ?? row.plan_slug}, ${intervals[row.billing_interval].toLowerCase()}`,
              <State key="s" tone={row.status === "failed" ? "danger" : row.status === "succeeded" ? "positive" : "neutral"}>{paymentStatuses[row.status]}</State>,
              <span key="d" className="whitespace-nowrap">{day(row.created_at)}</span>,
              <span key="a">{money(row.amount_minor, row.currency)}{row.refunded_minor > 0 ? <span className="type-small block text-muted">{money(row.refunded_minor, row.currency)} returned</span> : null}</span>,
            ],
          }))}
        />
        <Pages newer={page > 1 ? address(page - 1) : null} older={payments.length > size ? address(page + 1) : null} />
      </Section>
    </>
  );
}
