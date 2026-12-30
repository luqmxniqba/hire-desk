import type { Metadata } from "next";
import { Notice } from "@/components/ui/notice";
import { Chart } from "@/features/admin/chart";
import { Figure } from "@/features/admin/figure";
import { headlines, rates, readFigures, rolling } from "@/features/admin/figures";
import { PageTitle, Section, Views } from "@/features/admin/ui";
import { requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Figures" };

const ranges = { "30": "30 days", "90": "90 days", "180": "6 months" } as const;

export default async function FiguresPage({ searchParams }: PageProps<"/admin/figures">) {
  const viewer = await requireStaff("analytics.read");
  const asked = String((await searchParams).days ?? "90");
  const range = asked in ranges ? Number(asked) : 90;
  const figures = await readFigures(viewer, range);
  const daily = figures.daily.slice(-range);
  const skip = figures.daily.length - daily.length;
  const days = daily.map((row) => row.day);
  // Thirteen months are read so the first of the twelve has something to be compared with.
  const monthly = figures.monthly.slice(-12);
  const from = figures.monthly.length - monthly.length;
  const months = monthly.map((row) => row.month);
  const rate = rates(figures.monthly);
  const inHours = (minutes: number | null) => (minutes === null ? null : minutes / 60);

  return (
    <>
      <PageTitle title="Figures">Totals only. Nothing on this page can be traced to a member.</PageTitle>
      {figures.sample ? (
        <Notice tone="caution" className="mb-10" title="Sample figures">
          These were invented for the demonstration, so there is something to look at. A live service counts its own.
        </Notice>
      ) : null}
      {figures.daily.length === 0 ? (
        <p className="text-muted">Nothing has been counted yet. Figures are gathered once a day.</p>
      ) : (
        <>
          <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-4">
            {headlines(figures).map(({ key, ...figure }) => (
              <Figure key={key} {...figure} />
            ))}
          </div>

          <Section title="People" className="mt-20">
            <Views label="Period" items={Object.entries(ranges).map(([value, label]) => ({ href: `/admin/figures?days=${value}`, label, current: Number(value) === range }))} />
            <div className="grid gap-x-12 gap-y-14 xl:grid-cols-2">
              <Chart title="Active members" note="People who opened Escarla" period="day" measure="count" labels={days} series={[{ name: "In the last 30 days", values: daily.map((row) => row.monthly) }, { name: "That day", values: daily.map((row) => row.active) }]} />
              <Chart title="New registrations" note="People who finished joining each day" period="day" measure="count" labels={days} series={[{ name: "Finished joining", values: daily.map((row) => row.completed) }]} />
              <Chart title="Registrations completed" note="Of those who started, over the seven days up to each date" period="day" measure="percent" labels={days} series={[{ name: "Completed", values: rolling(figures.daily, (r) => r.completed, (r) => r.started).slice(skip) }]} />
              <Chart title="Identity checks passed" note="Of those who started, over the seven days up to each date" period="day" measure="percent" labels={days} series={[{ name: "Passed", values: rolling(figures.daily, (r) => r.passed, (r) => r.checks).slice(skip) }]} />
              <Chart title="Still here after 30 days" note="Of the people who joined the month before" period="month" measure="percent" labels={months} series={[{ name: "Came back", values: monthly.map((row) => row.retained) }]} />
            </div>
          </Section>

          <Section title="Membership" note="The last twelve months. The newest is still in progress." className="mt-20">
            <div className="mt-8 grid gap-x-12 gap-y-14 xl:grid-cols-2">
              <Chart title="Monthly recurring revenue" note="Yearly memberships count as a twelfth" period="month" measure="money" form="columns" labels={months} series={[{ name: "Recurring revenue", values: monthly.map((row) => row.revenue) }]} />
              <Chart title="Joined and left" note="Paying members" period="month" measure="count" form="columns" labels={months} series={[{ name: "Joined", values: monthly.map((row) => row.joined) }, { name: "Left", values: monthly.map((row) => row.left) }]} />
              <Chart title="Average revenue per paying member" period="month" measure="money" labels={months} series={[{ name: "Each member", values: rate.perMember.slice(from) }]} />
              <Chart title="Became paying members" note="Of everybody who finished joining that month" period="month" measure="percent" labels={months} series={[{ name: "Became paying members", values: rate.conversion.slice(from) }]} />
              <Chart title="Paying members who left" note="Of those who were paying when the month began" period="month" measure="percent" labels={months} series={[{ name: "Left", values: rate.churn.slice(from) }]} />
              <Chart title="What a member costs and brings in" note="Spending per new paying member, and what one is worth over their time here" period="month" measure="money" labels={months} series={[{ name: "Lifetime value", values: rate.lifetime.slice(from) }, { name: "Cost to find", values: rate.acquisition.slice(from) }]} />
            </div>
          </Section>

          <Section title="Safety" note="The last twelve months. Middle values, so one long case doesn’t hide the rest." className="mt-20">
            <div className="mt-8 grid gap-x-12 gap-y-14 xl:grid-cols-2">
              <Chart title="Time to a first response" period="month" measure="hours" labels={months} series={[{ name: "First response", values: monthly.map((row) => inHours(row.response)) }]} />
              <Chart title="Time to close a report" period="month" measure="hours" labels={months} series={[{ name: "Closed", values: monthly.map((row) => inHours(row.resolution)) }]} />
              <Chart title="First responses on time" note="Emergencies within the hour, urgent reports the same day" period="month" measure="percent" labels={months} series={[{ name: "On time", values: monthly.map((row) => row.onTime) }]} />
              <Chart title="Cases" period="month" measure="count" form="columns" labels={months} series={[{ name: "Opened", values: monthly.map((row) => row.opened) }, { name: "Closed", values: monthly.map((row) => row.closed) }]} />
            </div>
          </Section>

          <Section title="How these are counted" className="mt-20">
            <dl className="grid gap-x-12 gap-y-5 sm:grid-cols-2">
              {[
                ["Active member", "Somebody signed in who opened Escarla that day, counted once."],
                ["Recurring revenue", "What live memberships bring in each month at the price each member agreed to, with offers taken off while they last. Euros are counted at the rate set for them."],
                ["Paying members who left", "Memberships that ended that month and weren’t replaced, divided by the number of paying members when it began."],
                ["Cost of each new member", "Everything recorded as marketing spending that month, divided by the members who paid for the first time."],
                ["Lifetime value", "Average revenue per paying member divided by the average share who left over three months. It leaves out running costs, so treat it as an upper bound."],
                ["Still here after 30 days", "People who joined the month before and opened Escarla a month or more after joining."],
              ].map(([term, meaning]) => (
                <div key={term}>
                  <dt className="font-medium">{term}</dt>
                  <dd className="type-small mt-0.5 text-muted">{meaning}</dd>
                </div>
              ))}
            </dl>
          </Section>
        </>
      )}
    </>
  );
}
