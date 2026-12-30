import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DemoTag } from "@/components/ui/marks";
import { TimeAgo } from "@/components/ui/time-ago";
import { AskForCheck } from "@/features/admin/check";
import { EnforceDialog, ReinstateDialog } from "@/features/admin/enforce";
import { ContactDetails, MemberPhotographs } from "@/features/admin/evidence";
import { mayAskForCheck } from "@/features/admin/identity";
import {
  accountStatuses, caseStatuses, categories, enforcementKinds, failures, intervals, languages, planNames, signalKinds, subscriptionStatuses, ticketStatuses,
  verificationStatuses,
} from "@/features/admin/labels";
import { Facts, PageTitle, Quote, Section, State, textLink } from "@/features/admin/ui";
import { count, day, money } from "@/features/admin/words";
import type { Plan } from "@/lib/vocabulary";
import { placeName } from "@/server/areas";
import { asStaff, call, sql } from "@/server/db";
import type { AccountStatus } from "@/server/db/types.generated";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Member" };

type Overview = {
  id: string; status: AccountStatus; is_demo: boolean; locale: string; country: string; created_at: string; onboarded_at: string | null; last_active_at: string | null;
  suspended_until: string | null; deletion_due_at: string | null; display_name: string | null; public_id: string | null; headline: string | null; introduction: string | null;
  occupation: string | null; area_id: string | null; age: number | null; verified: boolean; plan: Plan; likes_sent: number; matches: number; messages_sent: number;
  reports_received: number; reports_made: number; blocked_by: number;
};

export default async function MemberPage({ params }: PageProps<"/admin/members/[id]">) {
  const viewer = await requireStaff("members.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const may = (permission: string) => canStaff(viewer, permission);
  const found = await asStaff(viewer.userId, async (tx) => {
    const overview = await call<Overview | null>(tx, sql`app.staff_member_overview(${id}::uuid)`);
    if (!overview) return null;
    return {
      overview,
      photos: await tx.selectFrom("photos").select(["id", "veil_data", "alt_text", "status", "audience"]).where("user_id", "=", id).where("removed_at", "is", null).orderBy("position").execute(),
      checks: may("verification.read") ? await tx.selectFrom("verifications").select(["id", "status", "failure_code", "started_at", "decided_at", "expires_at"]).where("user_id", "=", id).orderBy(sql`status = 'requested'`, "desc").orderBy("started_at", "desc").limit(5).execute() : [],
      cases: may("reports.read") ? await tx.selectFrom("moderation_cases").select(["id", "reference", "category", "status", "opened_at"]).where("subject_id", "=", id).orderBy("opened_at", "desc").execute() : [],
      decisions: may("reports.read") ? await tx.selectFrom("enforcement_actions").select(["id", "kind", "category", "member_message", "created_at", "ends_at", "revoked_at"]).where("user_id", "=", id).orderBy("created_at", "desc").execute() : [],
      signals: may("risk.read") ? await tx.selectFrom("risk_signals").select(["id", "kind", "score", "status", "created_at"]).where("user_id", "=", id).orderBy("created_at", "desc").limit(10).execute() : [],
      tickets: may("support.read") ? await tx.selectFrom("support_tickets").select(["id", "reference", "subject", "status"]).where("user_id", "=", id).orderBy("updated_at", "desc").limit(10).execute() : [],
      membership: may("billing.read")
        ? await tx.selectFrom("subscriptions as s").innerJoin("plan_prices as pp", "pp.id", "s.price_id").select(["s.plan_slug", "s.status", "s.current_period_end", "s.started_at", "pp.amount_minor", "pp.currency", "pp.billing_interval"]).where("s.user_id", "=", id).orderBy("s.started_at", "desc").limit(1).executeTakeFirst()
        : undefined,
      payments: may("billing.read") ? await tx.selectFrom("payments").select(["id", "invoice_number", "amount_minor", "refunded_minor", "currency", "status", "created_at"]).where("user_id", "=", id).orderBy("created_at", "desc").limit(6).execute() : [],
    };
  });
  if (!found) notFound();
  const { overview: member, photos, checks, cases, decisions, signals, tickets, membership, payments } = found;
  const name = member.display_name ?? "this member";
  const place = member.area_id ? await placeName("en", member.area_id, "area") : null;
  const live = decisions.find((decision) => ["restriction", "suspension", "ban"].includes(decision.kind) && !decision.revoked_at && (!decision.ends_at || decision.ends_at > new Date()));
  const limited = ["restricted", "suspended", "banned"].includes(member.status);
  const mayAsk = mayAskForCheck(viewer, member.status, checks[0]);

  return (
    <>
      <p className="type-small mb-3">
        <Link href="/admin/members" className={textLink}>Members</Link>
      </p>
      <PageTitle
        title={member.display_name ? `${member.display_name}${member.age ? `, ${member.age}` : ""}` : "Hasn’t finished registering"}
        aside={
          may("cases.manage") ? (
            <div className="flex flex-wrap gap-2">
              {limited && may("members.suspend") ? <ReinstateDialog member={id} name={name} category={live?.category ?? "other"} /> : null}
              {/* Nothing goes further than closing the account, so there the only decision left is to lift it. */}
              {member.status === "banned" ? null : (
                <EnforceDialog member={id} name={name} language={languages[member.locale] ?? "English"} mayOnlyWarn={!may("members.suspend")} />
              )}
            </div>
          ) : undefined
        }
      >
        <span className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <State tone={member.status === "active" ? "positive" : limited ? "danger" : "neutral"}>
            {accountStatuses[member.status]}
            {member.suspended_until ? ` until ${day(member.suspended_until)}` : ""}
            {member.deletion_due_at ? ` on ${day(member.deletion_due_at)}` : ""}
          </State>
          {place ? <span className="type-small">{place}</span> : null}
          {member.is_demo ? <DemoTag /> : null}
        </span>
      </PageTitle>

      <div className="grid gap-x-14 gap-y-14 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid content-start gap-14">
          <Section title="Profile" note="What other members can read.">
            {member.headline ? <p className="type-lead mb-3">{member.headline}</p> : null}
            {member.introduction ? <Quote>{member.introduction}</Quote> : <p className="text-muted">Nothing written yet.</p>}
            {member.occupation ? <p className="mt-4 text-muted">{member.occupation}</p> : null}
          </Section>

          {photos.length > 0 ? (
            <Section title="Photographs">
              <MemberPhotographs
                mayOpen={may("cases.manage")}
                photos={photos.map((photo) => ({ id: photo.id, veil: photo.veil_data, alt: photo.alt_text, status: photo.status, audience: photo.audience }))}
              />
            </Section>
          ) : null}

          {may("reports.read") ? (
            <Section title="Cases and decisions">
              {cases.length === 0 && decisions.length === 0 ? <p className="text-muted">Nothing on record.</p> : null}
              {cases.length > 0 ? (
                <ul className="divide-y divide-line border-y border-line">
                  {cases.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3.5">
                      <span>
                        <Link href={`/admin/cases/${item.id}`} className={textLink}>{categories[item.category]}</Link>
                        <span className="type-small ms-3 text-muted">{item.reference}</span>
                      </span>
                      <span className="type-small text-muted">{caseStatuses[item.status]}, {day(item.opened_at)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {decisions.length > 0 ? (
                <ol className="mt-7 grid gap-5">
                  {decisions.map((decision) => (
                    <li key={decision.id} className="border-s-2 border-line ps-4">
                      <p>
                        <span className="font-medium">{enforcementKinds[decision.kind]}</span>
                        <span className="type-small ms-3 text-muted">
                          {day(decision.created_at)}
                          {decision.revoked_at ? ". Lifted." : decision.ends_at ? `. Until ${day(decision.ends_at)}.` : ""}
                        </span>
                      </p>
                      {decision.member_message ? <p className="mt-1 max-w-prose text-ink-soft">{decision.member_message}</p> : null}
                    </li>
                  ))}
                </ol>
              ) : null}
            </Section>
          ) : null}

          {payments.length > 0 ? (
            <Section title="Payments">
              <ul className="divide-y divide-line border-y border-line">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                    <span>{day(payment.created_at)} <span className="type-small ms-2 text-muted">{payment.invoice_number}</span></span>
                    <span className="figures-tabular">
                      {money(payment.amount_minor, payment.currency)}
                      {payment.refunded_minor > 0 ? <span className="type-small ms-2 text-muted">{money(payment.refunded_minor, payment.currency)} returned</span> : payment.status === "failed" ? <span className="type-small ms-2 text-danger">Failed</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>

        <aside className="grid content-start gap-12">
          <Section title="Account">
            <Facts
              items={[
                ["Joined", day(member.created_at)],
                ["Last here", member.last_active_at ? <TimeAgo key="l" at={new Date(member.last_active_at).toISOString()} /> : "Never"],
                ["Language", languages[member.locale] ?? member.locale],
                ["Identity", member.verified ? "Verified" : "Not verified"],
                ["Membership", planNames[member.plan]],
                ...(member.public_id ? [["Profile", `/members/${member.public_id}`] as [string, string]] : []),
              ]}
            />
            {may("members.contact_reveal") ? <div className="mt-4"><ContactDetails member={id} /></div> : null}
          </Section>
          <Section title="Activity" note="Counts only. Nobody can browse messages.">
            <Facts
              items={[
                ["Likes sent", count(member.likes_sent)],
                ["Connections", count(member.matches)],
                ["Messages sent", count(member.messages_sent)],
                ["Reported by others", count(member.reports_received)],
                ["Reports made", count(member.reports_made)],
                ["Blocked by", count(member.blocked_by)],
              ]}
            />
          </Section>
          {membership ? (
            <Section title="Membership">
              <Facts
                items={[
                  ["Plan", `${planNames[membership.plan_slug as Plan]}, ${intervals[membership.billing_interval].toLowerCase()}`],
                  ["Price", money(membership.amount_minor, membership.currency)],
                  ["State", subscriptionStatuses[membership.status]],
                  [membership.status === "active" ? "Renews" : "Until", day(membership.current_period_end)],
                ]}
              />
            </Section>
          ) : null}
          {checks.length > 0 || mayAsk ? (
            <Section title="Identity checks">
              {checks.length === 0 ? <p className="text-muted">None yet.</p> : null}
              <ul className="type-small grid gap-2.5">
                {checks.map((check) => (
                  <li key={check.id}>
                    {verificationStatuses[check.status]}, {day(check.decided_at ?? check.started_at)}
                    {check.failure_code || check.expires_at ? (
                      <span className="block text-muted">{check.failure_code ? (failures[check.failure_code] ?? "No reason given") : `Good until ${day(check.expires_at!)}`}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
              {mayAsk ? <div className="mt-5"><AskForCheck member={id} name={name} /></div> : null}
            </Section>
          ) : null}
          {signals.length > 0 ? (
            <Section title="Alerts">
              <ul className="type-small grid gap-2.5">
                {signals.map((signal) => (
                  <li key={signal.id} className="flex justify-between gap-4">
                    <span>{signalKinds[signal.kind]}</span>
                    <span className="figures-tabular text-muted">{signal.status === "open" ? signal.score : signal.status === "actioned" ? "Acted on" : "Dismissed"}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {tickets.length > 0 ? (
            <Section title="Support">
              <ul className="type-small grid gap-2.5">
                {tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <Link href={`/admin/support/${ticket.id}`} className={textLink}>{ticket.subject}</Link>
                    <span className="block text-muted">{ticketStatuses[ticket.status]}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
