import type { Metadata } from "next";
import Link from "next/link";
import { TimeAgo } from "@/components/ui/time-ago";
import { languages, ticketStatuses, ticketTopics } from "@/features/admin/labels";
import { Nothing, PageTitle, PriorityState, Rows, State, Views } from "@/features/admin/ui";
import { asStaff, sql } from "@/server/db";
import { requireStaff } from "@/server/staff";
import type { TicketStatus } from "@/server/db/types.generated";

export const metadata: Metadata = { title: "Support" };

const views: Record<string, TicketStatus> = { waiting: "open", answered: "waiting_on_member", resolved: "resolved" };

export default async function SupportPage({ searchParams }: PageProps<"/admin/support">) {
  const viewer = await requireStaff("support.read");
  const asked = String((await searchParams).view ?? "waiting");
  const view = asked in views ? asked : "waiting";
  const { rows, tally } = await asStaff(viewer.userId, async (tx) => ({
    rows: await tx
      .selectFrom("support_tickets as t")
      .leftJoin("profiles as p", "p.user_id", "t.user_id")
      .leftJoin("accounts as a", "a.id", "t.user_id")
      .select(["t.id", "t.reference", "t.subject", "t.topic", "t.status", "t.priority", "t.updated_at", "t.user_id", "t.contact_name", "p.display_name", sql<string>`coalesce(a.locale, t.locale)`.as("locale")])
      .where("t.status", "=", views[view]!)
      // Conversations about a safety case are held in the case.
      .where("t.case_id", "is", null)
      .orderBy(sql`case when t.status = 'open' then array_position(array['emergency','urgent','routine']::app.priority[], t.priority) end`)
      // The longest wait first while something is owed; the newest first once it isn't.
      .orderBy("t.updated_at", view === "waiting" ? "asc" : "desc")
      .limit(100)
      .execute(),
    tally: await tx
      .selectFrom("support_tickets")
      .select(({ fn }) => [fn.countAll<number>().filterWhere("status", "=", "open").as("open"), fn.countAll<number>().filterWhere("status", "=", "waiting_on_member").as("answered")])
      .where("case_id", "is", null)
      .executeTakeFirstOrThrow(),
  }));
  return (
    <>
      <PageTitle title="Support">Safety questions and Elite members first, then in the order they arrived.</PageTitle>
      <Views flush
        label="Support requests"
        items={[
          { href: "/admin/support", label: ticketStatuses.open, count: Number(tally.open), current: view === "waiting" },
          { href: "/admin/support?view=answered", label: ticketStatuses.waiting_on_member, count: Number(tally.answered), current: view === "answered" },
          { href: "/admin/support?view=resolved", label: ticketStatuses.resolved, current: view === "resolved" },
        ]}
      />
      {rows.length === 0 ? (
        <Nothing flush>{view === "waiting" ? "Everybody has had a reply." : "Nothing here."}</Nothing>
      ) : (
        <Rows flush>
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={`/admin/support/${row.id}`} className="group grid gap-x-8 gap-y-1 py-5 md:grid-cols-[8rem_minmax(0,1fr)_auto] md:items-baseline">
                {row.status === "open" ? <PriorityState value={row.priority} /> : <State>{ticketStatuses[row.status]}</State>}
                <span className="min-w-0">
                  <span className="block font-medium underline-offset-4 group-hover:underline">{row.subject}</span>
                  <span className="type-small block text-muted">
                    {[row.user_id ? (row.display_name ?? "A member") : `${row.contact_name ?? "Somebody"}, without an account`, ticketTopics[row.topic] ?? row.topic, languages[row.locale] ?? row.locale, row.reference].join(" · ")}
                  </span>
                </span>
                <TimeAgo at={row.updated_at.toISOString()} className="type-small text-muted" />
              </Link>
            </li>
          ))}
        </Rows>
      )}
    </>
  );
}
