import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { passToSafety } from "@/features/admin/actions";
import { ChoiceField, ReasonField, StaffDialog } from "@/features/admin/forms";
import { ReplyToTicket } from "@/features/admin/reply";
import { categories, languages, planNames, ticketStatuses, ticketTopics } from "@/features/admin/labels";
import { Thread } from "@/features/admin/thread";
import { Facts, Member, PageTitle, PriorityState, Section, State, textLink } from "@/features/admin/ui";
import { day } from "@/features/admin/words";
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
  // What is said about a safety case is read and answered in the case.
  if (ticket.case_id) redirect(`/admin/cases/${ticket.case_id}`);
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
          <Thread lines={messages} writer={writer} team={team} />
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
          </Section>
          {canStaff(viewer, "support.reply") ? (
            <Section title="Is somebody at risk?">
              <p className="type-small mb-4 text-muted">If this is about anyone’s safety, or about what another member did, the safety team takes it from here.</p>
              <StaffDialog
                label="Pass to the safety team"
                title="Pass this to the safety team"
                description="It becomes a case, they’re told at once if it’s an emergency, and it leaves Support. If somebody could be hurt now, call 999 first."
                action={passToSafety}
                values={{ ticket: id }}
                confirm="Pass it on"
                done="The safety team has it."
                goTo="/admin/support"
              >
                <ChoiceField name="category" label="What it’s about" empty="Choose one" options={Object.entries(categories)} />
                <ReasonField label="What they should know" hint="Kept with the case. They can read everything said here." />
              </StaffDialog>
            </Section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
