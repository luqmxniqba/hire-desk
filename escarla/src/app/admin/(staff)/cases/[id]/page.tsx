import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/ui/notice";
import { TimeAgo } from "@/components/ui/time-ago";
import { caseStep, nameSubject, takeDown, toldAuthority, writeToReporter } from "@/features/admin/actions";
import { AskForCheck } from "@/features/admin/check";
import { Due } from "@/features/admin/due";
import { EmergencySteps } from "@/features/admin/emergency";
import { EnforceDialog } from "@/features/admin/enforce";
import { EvidenceButton, Everywhere, MemberPhotographs } from "@/features/admin/evidence";
import { ChoiceField, ReasonField, StaffButton, StaffDialog, TextField } from "@/features/admin/forms";
import { identity, latestCheck, mayAskForCheck } from "@/features/admin/identity";
import { accountStatuses, authorities, caseStatuses, categories, enforcementKinds, languages, photoReasons, picturedAs, signalKinds, sources } from "@/features/admin/labels";
import { Summary } from "@/features/admin/summary";
import { Thread } from "@/features/admin/thread";
import { Facts, Member, PageTitle, PriorityState, Quote, Section, State, textLink } from "@/features/admin/ui";
import { day, moment, plural } from "@/features/admin/words";
import { assistantConnected } from "@/server/assist/client";
import { asStaff } from "@/server/db";
import { removalDue } from "@/server/safety/removal";
import { canStaff, requireStaff } from "@/server/staff";
import type { ReportCategory } from "@/server/db/types.generated";

export const metadata: Metadata = { title: "Case" };

const happened: Record<string, string> = {
  opened: "Case opened", note: "Note", assigned: "Taken", escalated: "Escalated", alerted: "Team told", named: "Member named", wrote: "Wrote to whoever reported it",
  replied: "They wrote to us", check_asked: "Identity check asked for", check_answered: "Identity check answered", removed: "Taken down", copies: "Copies", action: "Decision",
  told_authority: "Reported to the authorities", closed: "Closed", reopened: "Reopened",
};

/** The photograph or the message a report is about: what was kept of it, and whether it can still be seen. */
function Reported({ report, name, mayOpen, mayTakeDown }: {
  report: { id: string; category: ReportCategory; pictured: string | null; source: string; message_id: string | null; photo_status: string | null; removed_at: Date | null };
  name: string;
  mayOpen: boolean;
  mayTakeDown: boolean;
}) {
  const kind = report.message_id ? "message" : "photo";
  const hidden = report.removed_at !== null || (kind === "photo" && report.photo_status !== null && report.photo_status !== "approved");
  // Its owner took it off, but whoever is in it asked for it to go, and copies may be elsewhere.
  const copies = hidden && report.pictured !== null && report.removed_at === null;
  const kept = ["message", "photo"].includes(report.source) || report.removed_at !== null;
  if (!kept) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      {mayOpen ? <EvidenceButton report={report.id} /> : null}
      {hidden ? <State tone="positive">No longer shown</State> : null}
      {mayTakeDown && (copies || (!hidden && (report.message_id || report.photo_status))) ? (
        <StaffDialog
          label={copies ? "Look for copies" : kind === "message" ? "Remove the message" : "Take the photograph down"}
          title={copies ? "Take down every copy" : kind === "message" ? "Remove this message" : "Take this photograph down"}
          description={
            copies
              ? "It has already gone from their profile. This finds the same picture anywhere else on Escarla."
              : kind === "message"
                ? "Whoever received it no longer sees it, and whoever sent it sees that it was removed. The copy kept as evidence stays."
                : `Nobody else will be able to see it. ${name} is told why, in their own language, and can appeal. The copy kept as evidence stays.`
          }
          action={takeDown}
          values={{ report: report.id, kind: copies ? "message" : kind }}
          confirm={copies ? "Take them down" : kind === "message" ? "Remove it" : "Take it down"}
          tone="danger"
          done="It’s no longer shown."
        >
          {copies || kind === "message" ? null : <ChoiceField name="why" label="What they will read" empty="Choose one" options={Object.entries(photoReasons)} />}
          <Everywhere always={report.pictured !== null} defaultChecked={report.category === "intimate_image_abuse"} />
          <ReasonField label="Your reasons" hint="For colleagues and the audit log. The member never sees this." />
        </StaffDialog>
      ) : null}
    </div>
  );
}

/** What the history says beside a step. Some keep a code or a number, which is put into words here. */
function said(event: { kind: string; actor_id: string | null; body: string }): string {
  if (event.kind === "opened") return "";
  // A case raised by another report carries only the kind of report.
  if (event.kind === "escalated" && !event.actor_id) return categories[event.body as ReportCategory] ?? event.body;
  if (event.kind === "copies") return `${Number(event.body) === 0 ? "No other copy was found." : `${plural(Number(event.body), "more copy", "more copies")} came down too.`} It can’t be uploaded again.`;
  if (event.kind === "told_authority") {
    const [authority = "", ...reference] = event.body.split(":");
    return `${authorities[authority] ?? authority}, reference ${reference.join(":")}`;
  }
  return event.body;
}

export default async function CasePage({ params }: PageProps<"/admin/cases/[id]">) {
  const viewer = await requireStaff("reports.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const found = await asStaff(viewer.userId, async (tx) => {
    const item = await tx.selectFrom("moderation_cases as c").selectAll("c").select(removalDue.as("removal")).where("c.id", "=", id).executeTakeFirst();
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
        .select(["r.id", "r.reporter_id", "r.category", "r.details", "r.pictured", "r.source", "r.message_id", "r.photo_id", "r.removed_at", "r.created_at", "p.display_name", "a.locale", "f.status as photo_status"])
        .where("r.case_id", "=", id)
        .orderBy("r.created_at", "desc")
        .execute(),
      events: await tx.selectFrom("case_events").selectAll().where("case_id", "=", id).orderBy("id", "desc").execute(),
      signals: subject ? await tx.selectFrom("risk_signals").select(["id", "kind", "score", "status"]).where("user_id", "=", subject.id).orderBy("score", "desc").execute() : [],
      decisions: subject
        ? await tx.selectFrom("enforcement_actions").select(["id", "kind", "category", "created_at", "ends_at", "revoked_at"]).where("user_id", "=", subject.id).orderBy("created_at", "desc").execute()
        : [],
      check: subject ? await latestCheck(tx, subject.id) : undefined,
      // To find the picture somebody means, when their report came without it.
      photographs: subject && item.removal
        ? await tx.selectFrom("photos").select(["id", "veil_data", "alt_text", "status", "audience"]).where("user_id", "=", subject.id).where("removed_at", "is", null).orderBy("position").execute()
        : [],
      told: await tx.selectFrom("authority_reports").select(["id", "authority", "reference", "made_at"]).where("case_id", "=", id).orderBy("made_at", "desc").execute(),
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
  const { item, subject, reports, events, signals, decisions, check, photographs, told, others, conversations, said: spoken, team } = found;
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
    const lines = spoken.filter(({ ticket_id }) => ticket_id === conversation?.id);
    // A report from outside is itself the first message, and is already on the page.
    if (lines[0]?.body.slice(0, 2000) === report.details) lines.shift();
    return [{
      report: report.id,
      name: person ? (report.display_name ?? "a member") : (conversation?.contact_name ?? "the visitor"),
      member: person !== null,
      reference: conversation?.reference,
      language: languages[(person ? report.locale : conversation?.locale) ?? "en"] ?? "English",
      // The notice that a picture is gone goes out by itself.
      told: reports.some(({ reporter_id, pictured, removed_at }) => reporter_id === person && pictured && removed_at),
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
          {item.removal ? <span className="type-small">Take down: <Due at={new Date(item.removal).toISOString()} /></span> : null}
          {item.status === "open" && !item.removal ? <Due at={new Date(item.due_at).toISOString()} className="type-small" /> : null}
        </span>
      </PageTitle>

      <div className="grid gap-x-14 gap-y-14 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid content-start gap-14">
          {closer ? (
            <Notice title="Asked to look again">
              Whoever reported this thinks we got it wrong. {closer === viewer.userId ? "You closed it, so somebody else has to take it. You can still add a note." : `${named.get(closer) ?? "A former colleague"} closed it. Read everything as if for the first time, and answer within ${item.remove_by ? "a day" : "five working days"}.`}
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
                  {report.pictured ? <p className="mb-3 max-w-prose">{picturedAs[report.pictured]}</p> : null}
                  {report.details ? <Quote>{report.details}</Quote> : <p className="text-muted">They didn’t add anything.</p>}
                  <Reported report={report} name={name} mayOpen={canStaff(viewer, "evidence.read")} mayTakeDown={mayWork} />
                  {report.pictured && !report.photo_id && !report.message_id && !report.removed_at && mayDecide ? (
                    <div className="mt-6">
                      <p className="max-w-prose text-muted">
                        They didn’t send the picture itself.{" "}
                        {!subject ? "Say who it’s about, and that person’s photographs appear here." : null}
                        {photographs.length > 0 ? `If it’s one of ${name}’s photographs, take it down from here, so that this case knows it’s gone. ` : null}
                        {!subject
                          ? null
                          : report.reporter_id
                            ? "If it’s in a message, ask them to report it there, with the three dots beside it."
                            : "If it was sent in a message, ask whoever received it to report it there, with the three dots beside it."}
                      </p>
                      {photographs.length > 0 ? (
                        <div className="mt-3">
                          <MemberPhotographs
                            mayOpen
                            report={report.id}
                            photos={photographs.map((photo) => ({ id: photo.id, veil: photo.veil_data, alt: photo.alt_text, status: photo.status, audience: photo.audience }))}
                          />
                        </div>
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
                    {person.lines.length > 0 ? <Thread lines={person.lines} writer={person.name} team={named} /> : <p className="text-muted">{person.told ? "They were told as soon as it came down. Nobody has written to them otherwise." : "Nobody has written to them yet."}</p>}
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
                    <span className="block max-w-prose whitespace-pre-line empty:hidden">{said(event)}</span>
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
          {told.length > 0 || canStaff(viewer, "members.suspend") ? (
            <Section title="The authorities">
              {told.length > 0 ? (
                <ul className="mb-4 grid gap-3">
                  {told.map((report) => (
                    <li key={report.id}>
                      <span className="font-medium">{authorities[report.authority]}</span>, {day(report.made_at)}
                      <span className="type-small block text-muted">Their reference: {report.reference}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="type-small mb-4 text-muted">
                {item.keep_until && new Date(item.keep_until) > new Date()
                  ? `Nothing about ${subject ? name : "this case"} is deleted before ${day(item.keep_until)}.`
                  : "If you report this to the police or the National Crime Agency, say so here. It keeps everything for as long as the law asks."}
              </p>
              {canStaff(viewer, "members.suspend") ? (
                <StaffDialog
                  label={told.length > 0 ? "Add another report" : "Say who was told"}
                  title="Reported to the authorities"
                  description="From now on nothing about this person is deleted for a year, even if they close their account. Don’t tell them that you’ve reported it."
                  action={toldAuthority}
                  values={{ case: id }}
                  confirm="Save it"
                  done="Saved. Everything is being kept."
                >
                  <ChoiceField name="authority" label="Who was told" empty="Choose one" options={Object.entries(authorities)} />
                  <TextField name="reference" label="The reference they gave" hint="The National Crime Agency’s has to be kept for five years, and it will be." maxLength={120} autoComplete="off" />
                </StaffDialog>
              ) : null}
            </Section>
          ) : null}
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
