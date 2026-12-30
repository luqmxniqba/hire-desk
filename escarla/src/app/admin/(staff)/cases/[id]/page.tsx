import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/ui/notice";
import { TimeAgo } from "@/components/ui/time-ago";
import { caseStep, nameSubject, takeDown, writeToReporter } from "@/features/admin/actions";
import { AskForCheck } from "@/features/admin/check";
import { Due } from "@/features/admin/due";
import { EmergencySteps } from "@/features/admin/emergency";
import { EnforceDialog } from "@/features/admin/enforce";
import { EvidenceButton } from "@/features/admin/evidence";
import { ChoiceField, ReasonField, StaffButton, StaffDialog, TextField } from "@/features/admin/forms";
import { identity, latestCheck, mayAskForCheck } from "@/features/admin/identity";
import { accountStatuses, caseStatuses, categories, enforcementKinds, languages, photoReasons, signalKinds, sources } from "@/features/admin/labels";
import { Summary } from "@/features/admin/summary";
import { Thread } from "@/features/admin/thread";
import { Facts, Member, PageTitle, PriorityState, Quote, Section, State, textLink } from "@/features/admin/ui";
import { day, moment } from "@/features/admin/words";
import { assistantConnected } from "@/server/assist/client";
import { asStaff } from "@/server/db";
import { canStaff, requireStaff } from "@/server/staff";
import type { ReportCategory } from "@/server/db/types.generated";

export const metadata: Metadata = { title: "Case" };

const happened: Record<string, string> = {
  opened: "Case opened", note: "Note", assigned: "Taken", escalated: "Escalated", alerted: "Team told", named: "Member named", wrote: "Wrote to whoever reported it",
  replied: "They wrote to us", check_asked: "Identity check asked for", check_answered: "Identity check answered", removed: "Taken down", action: "Decision", closed: "Closed", reopened: "Reopened",
};

export default async function CasePage({ params }: PageProps<"/admin/cases/[id]">) {
  const viewer = await requireStaff("reports.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const found = await asStaff(viewer.userId, async (tx) => {
    const item = await tx.selectFrom("moderation_cases").selectAll().where("id", "=", id).executeTakeFirst();
    if (!item) return null;
    const subject = item.subject_id
      ? await tx.selectFrom("accounts as a").leftJoin("profiles as p", "p.user_id", "a.id").select(["a.id", "a.status", "a.locale", "a.created_at", "p.display_name"]).where("a.id", "=", item.subject_id).executeTakeFirst()
      : undefined;
    return {
      item,
      subject,
      reports: await tx
        .selectFrom("reports as r")
        .leftJoin("accounts as a", "a.id", "r.reporter_id")
        .leftJoin("profiles as p", "p.user_id", "r.reporter_id")
        .leftJoin("photos as f", "f.id", "r.photo_id")
        .select(["r.id", "r.reporter_id", "r.category", "r.details", "r.source", "r.message_id", "r.removed_at", "r.created_at", "p.display_name", "a.locale", "f.status as photo_status"])
        .where("r.case_id", "=", id)
        .orderBy("r.created_at", "desc")
        .execute(),
      events: await tx.selectFrom("case_events").selectAll().where("case_id", "=", id).orderBy("id", "desc").execute(),
      signals: subject ? await tx.selectFrom("risk_signals").select(["id", "kind", "score", "status"]).where("user_id", "=", subject.id).orderBy("score", "desc").execute() : [],
      decisions: subject
        ? await tx.selectFrom("enforcement_actions").select(["id", "kind", "category", "created_at", "ends_at", "revoked_at"]).where("user_id", "=", subject.id).orderBy("created_at", "desc").execute()
        : [],
      check: subject ? await latestCheck(tx, subject.id) : undefined,
      others: subject ? await tx.selectFrom("moderation_cases").select(["id", "reference", "category", "status"]).where("subject_id", "=", subject.id).where("id", "<>", id).orderBy("opened_at", "desc").execute() : [],
      conversations: await tx
        .selectFrom("support_tickets")
        .select(["id", "user_id", "contact_name", "locale", "reference"])
        .where("case_id", "=", id)
        .execute(),
      said: await tx
        .selectFrom("support_messages as m")
        .innerJoin("support_tickets as t", "t.id", "m.ticket_id")
        .select(["m.id", "m.ticket_id", "m.author_kind", "m.author_id", "m.body", "m.created_at"])
        .where("t.case_id", "=", id)
        .orderBy("m.id")
        .execute(),
      team: await tx.selectFrom("staff").select(["user_id", "display_name", "role", "active"]).orderBy("display_name").execute(),
    };
  });
  if (!found) notFound();
  const { item, subject, reports, events, signals, decisions, check, others, conversations, said, team } = found;
  const named = new Map(team.map((person) => [person.user_id, person.display_name]));
  const name = subject?.display_name ?? "this member";
  const closed = item.status === "closed";
  const mayWork = canStaff(viewer, "cases.manage");
  // Kept after closing only when whoever reported it has asked for a second look.
  const closer = closed ? null : item.closed_by;
  const mayDecide = mayWork && closer !== viewer.userId;
  const mayClose = mayDecide && (item.priority !== "emergency" || canStaff(viewer, "members.suspend"));

  // One conversation with each person who reported, however many times they did.
  const people = [...new Set(reports.map((report) => report.reporter_id))].flatMap((person) => {
    const report = reports.find(({ reporter_id }) => reporter_id === person)!;
    const conversation = conversations.find(({ user_id }) => user_id === person);
    // Somebody who has since left can't be written to.
    if (!person && !conversation) return [];
    const lines = said.filter(({ ticket_id }) => ticket_id === conversation?.id);
    // A report from outside is itself the first message, and is already on the page.
    if (lines[0]?.body.slice(0, 2000) === report.details) lines.shift();
    return [{
      report: report.id,
      name: person ? (report.display_name ?? "a member") : (conversation?.contact_name ?? "the visitor"),
      member: person !== null,
      reference: conversation?.reference,
      language: languages[(person ? report.locale : conversation?.locale) ?? "en"] ?? "English",
      lines,
    }];
  });

  return (
    <>
      <p className="type-small mb-3">
        <Link href="/admin/cases" className={textLink}>Cases</Link> <span className="text-muted">/ {item.reference}</span>
      </p>
      <PageTitle
        title={categories[item.category]}
        aside={
          mayWork ? (
            <div className="flex flex-wrap gap-2">
              {closed ? (
                <StaffDialog label="Reopen" title="Reopen this case" action={caseStep} values={{ case: id, step: "reopen" }} confirm="Reopen it" done="The case is open again.">
                  <ReasonField name="note" />
                </StaffDialog>
              ) : (
                <>
                  {item.assigned_to === viewer.userId || !mayDecide ? null : <StaffButton action={caseStep} values={{ case: id, step: "assign" }} done="It’s yours.">Take the case</StaffButton>}
                  {subject ? (
                    <EnforceDialog member={subject.id} name={name} language={languages[subject.locale] ?? "English"} caseId={id} category={item.category} mayOnlyWarn={!canStaff(viewer, "members.suspend")} />
                  ) : null}
                  {mayClose ? (
                    <StaffDialog label="Close" title="Close this case" description="Everyone who reported is told it has been looked at, but not what was decided." action={caseStep} values={{ case: id, step: "close" }} confirm="Close the case" done="Case closed.">
                      <ReasonField name="note" label="What was found and decided" hint="Kept with the case." />
                    </StaffDialog>
                  ) : null}
                </>
              )}
            </div>
          ) : undefined
        }
      >
        <span className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <PriorityState value={item.priority} />
          <State tone={item.status === "escalated" ? "danger" : closed ? "positive" : "neutral"}>{caseStatuses[item.status]}</State>
          {item.status === "open" ? <Due at={new Date(item.due_at).toISOString()} className="type-small" /> : null}
        </span>
      </PageTitle>

      <div className="grid gap-x-14 gap-y-14 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid content-start gap-14">
          {closer ? (
            <Notice title="Asked to look again">
              Whoever reported this thinks we got it wrong. {closer === viewer.userId ? "You closed it, so somebody else has to take it. You can still add a note." : `${named.get(closer) ?? "A former colleague"} closed it. Read everything as if for the first time, and answer within five working days.`}
            </Notice>
          ) : null}
          {closed ? null : <EmergencySteps category={item.category} priority={item.priority} />}

          <Section title="Summary">
            <Summary caseId={id} text={item.suggested_summary} mayAsk={mayWork && !closed} connected={assistantConnected()} />
          </Section>

          <Section title={reports.length === 1 ? "The report" : `${reports.length} reports`}>
            {reports.length === 0 ? <p className="text-muted">Nobody has reported this member. The case was opened by an automatic check.</p> : null}
            <ul className="grid gap-9">
              {reports.map((report) => (
                <li key={report.id}>
                  <p className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <span className="font-medium">{categories[report.category as ReportCategory]}</span>
                    <TimeAgo at={report.created_at.toISOString()} className="type-small text-muted" />
                  </p>
                  <p className="type-small mb-3 text-muted">
                    {sources[report.source]}, from {report.reporter_id ? <Member id={report.reporter_id} name={report.display_name} /> : "somebody without an account"}
                  </p>
                  {report.details ? <Quote>{report.details}</Quote> : <p className="text-muted">They didn’t add anything.</p>}
                  {["message", "photo"].includes(report.source) ? (
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                      {canStaff(viewer, "evidence.read") ? <EvidenceButton report={report.id} /> : null}
                      {report.removed_at || (report.source === "photo" && report.photo_status !== "approved") ? (
                        <State tone="positive">No longer shown</State>
                      ) : mayWork && (report.message_id || report.photo_status) ? (
                        <StaffDialog
                          label={report.message_id ? "Remove the message" : "Take the photograph down"}
                          title={report.message_id ? "Remove this message" : "Take this photograph down"}
                          description={
                            report.message_id
                              ? "Whoever received it no longer sees it, and whoever sent it sees that it was removed. The copy kept as evidence stays."
                              : `Nobody else will be able to see it. ${name} is told why, in their own language, and can appeal. The copy kept as evidence stays.`
                          }
                          action={takeDown}
                          values={{ report: report.id, kind: report.message_id ? "message" : "photo" }}
                          confirm={report.message_id ? "Remove it" : "Take it down"}
                          tone="danger"
                          done="It’s no longer shown."
                        >
                          {report.message_id ? null : <ChoiceField name="why" label="What they will read" empty="Choose one" options={Object.entries(photoReasons)} />}
                          <ReasonField label="Your reasons" hint="For colleagues and the audit log. The member never sees this." />
                        </StaffDialog>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>

          {people.length > 0 ? (
            <Section title={people.length === 1 ? `Conversation with ${people[0]!.name}` : "Conversations"} note={people.length === 1 ? undefined : "Each person sees only their own."}>
              <ul className="grid gap-12">
                {people.map((person) => (
                  <li key={person.report}>
                    {people.length > 1 ? <h3 className="mb-4 font-medium">{person.name}</h3> : null}
                    {person.member ? null : <p className="type-small mb-4 text-muted">They wrote in without an account, and know this as {person.reference}.</p>}
                    {person.lines.length > 0 ? <Thread lines={person.lines} writer={person.name} team={named} /> : <p className="text-muted">Nobody has written to them yet.</p>}
                    {mayDecide ? (
                      <div className="mt-6">
                        <StaffDialog
                          label={`Write to ${person.name}`}
                          title={`Write to ${person.name}`}
                          description={
                            person.member
                              ? "They’re told by email that there’s a message, and read it once they’ve signed in."
                              : "They don’t have an account, so this goes to them by email in full."
                          }
                          action={writeToReporter}
                          values={{ report: person.report }}
                          confirm="Send it"
                          done="Sent."
                        >
                          <TextField long limit={4000} name="body" label="Your message" hint={`Write in ${person.language}. Somebody else may see their phone, so leave out anything that could put them at risk.`} />
                        </StaffDialog>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section
            title="History"
            aside={
              mayWork ? (
                <span className="flex flex-wrap gap-2">
                  <StaffDialog label="Add a note" variant="quiet" title="Add a note" action={caseStep} values={{ case: id, step: "note" }} confirm="Add the note" done="Note added.">
                    <ReasonField name="note" label="Note" hint="Colleagues working on the case can read it." />
                  </StaffDialog>
                </span>
              ) : undefined
            }
          >
            <ol className="grid gap-5">
              {events.map((event) => (
                <li key={event.id} className="grid gap-x-6 gap-y-0.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
                  <span className="type-small text-muted">{moment(event.created_at)}</span>
                  <span>
                    <span className="font-medium">{happened[event.kind] ?? event.kind}</span>
                    <span className="text-muted">{event.actor_id ? `, ${named.get(event.actor_id) ?? "former colleague"}` : ""}</span>
                    {event.body && event.kind !== "opened" ? (
                      <span className="block max-w-prose whitespace-pre-line">
                        {/* A case raised by another report carries only the kind of report. */}
                        {event.kind === "escalated" && !event.actor_id ? (categories[event.body as ReportCategory] ?? event.body) : event.body}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <aside className="grid content-start gap-12">
          <Section title="Who it’s about">
            {subject ? (
              <>
                <Facts
                  items={[
                    ["Name", <Member key="name" id={subject.id} name={subject.display_name} link={canStaff(viewer, "members.read")} />],
                    ["Account", accountStatuses[subject.status]],
                    ["Identity", identity(check)],
                    ["Joined", day(subject.created_at)],
                    ["Language", languages[subject.locale] ?? subject.locale],
                  ]}
                />
                {decisions.length > 0 ? (
                  <ul className="type-small mt-4 grid gap-2">
                    {decisions.map((decision) => (
                      <li key={decision.id}>
                        {enforcementKinds[decision.kind]}, {day(decision.created_at)}
                        <span className="block text-muted">
                          {categories[decision.category]}
                          {decision.revoked_at ? ". Lifted." : decision.ends_at ? `. Until ${day(decision.ends_at)}.` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="type-small mt-4 text-muted">No earlier decisions.</p>
                )}
                {!closed && mayDecide && mayAskForCheck(viewer, subject.status, check) ? (
                  <div className="mt-5"><AskForCheck member={subject.id} name={name} caseId={id} /></div>
                ) : null}
              </>
            ) : (
              conversations.length > 0 && !events.some(({ kind }) => kind === "named") ? (
                <>
                  <p className="text-muted">Nobody has been named yet. Find the right person under Members, then say so here, and what’s already known about them appears.</p>
                  {mayWork && !closed ? (
                    <div className="mt-4">
                      <StaffDialog label="Say who it’s about" title="Say who it’s about" action={nameSubject} values={{ case: id }} confirm="Name them" done="Added to the case.">
                        <TextField name="member" label="Email address, or the address of their page here" hint="Open their page under Members and copy its address." autoComplete="off" />
                        <ReasonField label="How you know" hint="Kept with the case." />
                      </StaffDialog>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-muted">The account no longer exists.</p>
              )
            )}
          </Section>
          {signals.length > 0 ? (
            <Section title="Alerts">
              <ul className="divide-y divide-line border-y border-line">
                {signals.map((signal) => (
                  <li key={signal.id} className="flex items-baseline justify-between gap-4 py-2.5">
                    <span className="type-small">{signalKinds[signal.kind]}</span>
                    <span className="type-small figures-tabular text-muted">{signal.status === "open" ? signal.score : signal.status === "actioned" ? "Acted on" : "Dismissed"}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {others.length > 0 ? (
            <Section title="Other cases">
              <ul className="grid gap-2">
                {others.map((other) => (
                  <li key={other.id} className="type-small">
                    <Link href={`/admin/cases/${other.id}`} className={textLink}>{other.reference}</Link> <span className="text-muted">{categories[other.category]}, {caseStatuses[other.status].toLowerCase()}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {mayWork && !closed ? (
            <Section title="Pass it on" note={mayDecide && !mayClose ? "A safety lead or the owner closes an emergency." : undefined}>
              <div className="flex flex-wrap gap-2">
                <StaffDialog label="Give to a colleague" title="Give this case to a colleague" action={caseStep} values={{ case: id, step: "assign" }} confirm="Give it to them" done="Passed on.">
                  <ChoiceField
                    name="assignee"
                    label="Colleague"
                    options={team.filter((person) => person.active && ["owner", "safety_lead", "moderator"].includes(person.role) && person.user_id !== item.assigned_to && person.user_id !== closer).map((person) => [person.user_id, person.display_name] as const)}
                  />
                </StaffDialog>
                {item.status === "escalated" ? null : (
                  <StaffDialog label="Escalate" variant="danger" title="Escalate this case" description="It becomes an emergency and is due within the hour. Phone the safeguarding lead as well." action={caseStep} values={{ case: id, step: "escalate" }} confirm="Escalate" tone="danger" done="Escalated.">
                    <ReasonField name="note" label="What has changed" hint="Kept with the case." />
                  </StaffDialog>
                )}
              </div>
              <p className="type-small mt-4 text-muted">{item.assigned_to ? `With ${named.get(item.assigned_to) ?? "a former colleague"}.` : "Nobody has taken it."}</p>
            </Section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
