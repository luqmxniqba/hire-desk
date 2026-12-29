import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReplyToTicket } from "@/features/admin/reply";
import { languages, planNames, ticketStatuses, ticketTopics } from "@/features/admin/labels";
import { Facts, Member, PageTitle, PriorityState, Section, State, textLink } from "@/features/admin/ui";
import { day, moment } from "@/features/admin/words";
import { cn } from "@/lib/cn";
import type { Plan } from "@/lib/vocabulary";
import { asStaff, call, sql } from "@/server/db";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Support request" };

export default async function TicketPage({ params }: PageProps<"/admin/support/[id]">) {
  const viewer = await requireStaff("support.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const found = await asStaff(viewer.userId, async (tx) => {
    const ticket = await tx
      .selectFrom("support_tickets as t")
      .leftJoin("profiles as p", "p.user_id", "t.user_id")
      .leftJoin("accounts as a", "a.id", "t.user_id")
      .select(["t.id", "t.reference", "t.subject", "t.topic", "t.status", "t.priority", "t.created_at", "t.user_id", "t.contact_name", "t.case_id", "t.assigned_to", "p.display_name", sql<string>`coalesce(a.locale, t.locale)`.as("locale")])
      .where("t.id", "=", id)
      .executeTakeFirst();
    if (!ticket) return null;
    return {
      ticket,
      plan: ticket.user_id && canStaff(viewer, "members.read") ? (await call<{ plan: Plan } | null>(tx, sql`app.staff_member_overview(${ticket.user_id}::uuid)`))?.plan : undefined,
      messages: await tx.selectFrom("support_messages").selectAll().where("ticket_id", "=", id).orderBy("id").execute(),
      team: new Map((await tx.selectFrom("staff").select(["user_id", "display_name"]).execute()).map((row) => [row.user_id, row.display_name])),
    };
  });
  if (!found) notFound();
  const { ticket, plan, messages, team } = found;
  const language = languages[ticket.locale] ?? "English";
  const writer = ticket.user_id ? (ticket.display_name ?? "The member") : (ticket.contact_name ?? "The visitor");
  return (
    <>
      <p className="type-small mb-3">
        <Link href="/admin/support" className={textLink}>Support</Link> <span className="text-muted">/ {ticket.reference}</span>
      </p>
      <PageTitle title={ticket.subject}>
        <span className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <PriorityState value={ticket.priority} />
          <State tone={ticket.status === "resolved" ? "positive" : "neutral"}>{ticketStatuses[ticket.status]}</State>
        </span>
      </PageTitle>
      <div className="grid gap-x-14 gap-y-14 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="max-w-2xl">
          <ol className="grid gap-8">
            {messages.map((message) => (
              <li key={message.id} className={cn("border-s-2 ps-5", message.author_kind === "staff" ? "border-ornament" : "border-line")}>
                <p className="type-small text-muted">
                  <span className="font-medium text-ink">{message.author_kind === "staff" ? (message.author_id ? (team.get(message.author_id) ?? "A former colleague") : "Escarla") : writer}</span>
                  <span className="ms-3">{moment(message.created_at)}</span>
                </p>
                <p className="mt-1.5 whitespace-pre-line [overflow-wrap:anywhere]">{message.body}</p>
              </li>
            ))}
          </ol>
          {canStaff(viewer, "support.reply") ? (
            <ReplyToTicket
              ticket={id}
              hint={`Write in ${language}. ${ticket.user_id ? "They’re told by email that there’s a reply, and read it once they’ve signed in." : "They don’t have an account, so this goes to them by email in full."}`}
            />
          ) : null}
        </div>
        <aside className="grid content-start gap-12">
          <Section title="Who’s asking">
            <Facts
              items={[
                ["Name", ticket.user_id ? <Member key="m" id={ticket.user_id} name={ticket.display_name} link={canStaff(viewer, "members.read")} /> : (ticket.contact_name ?? "Not given")],
                ["Account", ticket.user_id ? "Member" : "None"],
                ...(plan ? ([["Membership", planNames[plan]]] as [string, string][]) : []),
                ["Language", language],
                ["About", ticketTopics[ticket.topic] ?? ticket.topic],
                ["Asked", day(ticket.created_at)],
                ["With", ticket.assigned_to ? (team.get(ticket.assigned_to) ?? "A former colleague") : "Nobody yet"],
              ]}
            />
            {ticket.case_id ? (
              <p className="type-small mt-4">
                This is also a safety report.{" "}
                {canStaff(viewer, "reports.read") ? <Link href={`/admin/cases/${ticket.case_id}`} className={textLink}>Open the case</Link> : "The safety team has it as a case."}
              </p>
            ) : null}
          </Section>
        </aside>
      </div>
    </>
  );
}
