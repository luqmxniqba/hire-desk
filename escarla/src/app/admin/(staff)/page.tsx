import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@/components/ui/notice";
import { regionalFormat } from "@/i18n/format";
import { Due } from "@/features/admin/due";
import { Figure } from "@/features/admin/figure";
import { headlines, readFigures } from "@/features/admin/figures";
import { readQueues } from "@/features/admin/queues";
import { roles } from "@/features/admin/labels";
import { PageTitle, Section, textLink } from "@/features/admin/ui";
import { count, plural } from "@/features/admin/words";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Today" };

export default async function TodayPage() {
  const viewer = await requireStaff();
  const [queues, figures] = await Promise.all([readQueues(viewer), canStaff(viewer, "analytics.read") ? readFigures(viewer, 30) : null]);
  const waiting = queues.filter((queue) => queue.waiting > 0);
  const emergency = queues.find((queue) => queue.emergencies);
  const chosen = figures ? headlines(figures).filter(({ key }) => ["monthly", "completion", "revenue", "response"].includes(key)) : [];
  return (
    <>
      <PageTitle title={regionalFormat("en").dateTime(new Date(), { weekday: "long", day: "numeric", month: "long" })}>
        <p>
          {viewer.staff!.name}, {roles[viewer.staff!.role].name.toLowerCase()}. {roles[viewer.staff!.role].about}.
        </p>
      </PageTitle>

      {emergency?.emergencies ? (
        <Notice tone="danger" className="mb-10" title={`${plural(emergency.emergencies, "emergency", "emergencies")} waiting for a first response`}>
          <p>
            Somebody may be at risk. An emergency gets its first response within an hour of the report.{" "}
            <Link href="/admin/cases" className={textLink}>
              Open the cases
            </Link>
          </p>
        </Notice>
      ) : null}

      {queues.length > 0 ? (
        <Section title={waiting.length > 0 ? "Waiting for somebody" : "Nothing is waiting"}>
          <ul className="divide-y divide-line border-y border-line">
            {queues.map((queue) => (
              <li key={queue.href}>
                <Link href={queue.href} className="group grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-0.5 py-4 sm:grid-cols-[4rem_14rem_minmax(0,1fr)_auto]">
                  <span className="figures-tabular text-[1.375rem] font-medium leading-none max-sm:order-2 max-sm:text-end">{count(queue.waiting)}</span>
                  <span className="font-medium underline-offset-4 group-hover:underline max-sm:order-1">{queue.name}</span>
                  <span className="type-small text-muted max-sm:order-3 max-sm:col-span-2">{queue.waiting > 0 ? queue.note : "All done"}</span>
                  <span className="type-small max-sm:order-4 max-sm:col-span-2">{queue.due ? <Due at={queue.due} /> : null}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {figures ? (
        <Section
          className={queues.length > 0 ? "mt-16" : undefined}
          title="How it’s going"
          note={figures.sample ? "Sample figures, invented for the demonstration." : undefined}
          aside={<Link href="/admin/figures" className={textLink}>All figures</Link>}
        >
          <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-4">
            {chosen.map(({ key, ...figure }) => (
              <Figure key={key} {...figure} />
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}
