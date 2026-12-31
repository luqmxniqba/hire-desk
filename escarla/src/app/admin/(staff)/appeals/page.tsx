import type { Metadata } from "next";
import Link from "next/link";
import { decideAppeal } from "@/features/admin/actions";
import { Due } from "@/features/admin/due";
import { ChoiceField, ReasonField, StaffDialog } from "@/features/admin/forms";
import { appealStatuses, categories, enforcementKinds, languages } from "@/features/admin/labels";
import { afterWorkingDays } from "@/features/admin/queues";
import { Member, Nothing, PageTitle, Quote, Rows, Section, Table, textLink } from "@/features/admin/ui";
import { day } from "@/features/admin/words";
import { asStaff } from "@/server/db";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Appeals" };

export default async function AppealsPage() {
  const viewer = await requireStaff("reports.read");
  const { waiting, decided, team } = await asStaff(viewer.userId, async (tx) => {
    const base = () =>
      tx
        .selectFrom("appeals as a")
        .innerJoin("enforcement_actions as e", "e.id", "a.action_id")
        .leftJoin("profiles as p", "p.user_id", "a.user_id")
        .leftJoin("accounts as acc", "acc.id", "a.user_id")
        .select([
          "a.id", "a.user_id", "a.statement", "a.status", "a.created_at", "a.decided_at", "a.decided_by", "a.decision_note", "p.display_name", "acc.locale",
          "e.kind", "e.category", "e.member_message", "e.created_at as decision_at", "e.created_by", "e.ends_at", "e.case_id",
        ]);
    return {
      waiting: await base().where("a.status", "in", ["submitted", "in_review"]).orderBy("a.created_at").execute(),
      decided: await base().where("a.status", "in", ["upheld", "overturned"]).orderBy("a.decided_at", "desc").limit(30).execute(),
      team: new Map((await tx.selectFrom("staff").select(["user_id", "display_name"]).execute()).map((row) => [row.user_id, row.display_name])),
    };
  });
  const mayDecide = canStaff(viewer, "appeals.decide");
  return (
    <>
      <PageTitle title="Appeals">Somebody who had no part in the first decision looks at it again. Members are promised an answer within five working days.</PageTitle>
      {waiting.length === 0 ? (
        <Nothing>No appeals are waiting.</Nothing>
      ) : (
        <Rows>
          {waiting.map((appeal) => {
            const own = appeal.created_by === viewer.userId;
            return (
              <li key={appeal.id} className="grid gap-x-12 gap-y-6 py-8 lg:grid-cols-2">
                <div>
                  <p className="flex flex-wrap items-baseline justify-between gap-x-6">
                    <span className="font-medium"><Member id={appeal.user_id} name={appeal.display_name} /> says</span>
                    <Due at={afterWorkingDays(appeal.created_at, 5).toISOString()} className="type-small" />
                  </p>
                  <Quote className="mt-3">{appeal.statement}</Quote>
                </div>
                <div>
                  <p className="font-medium">{enforcementKinds[appeal.kind]}</p>
                  <p className="type-small text-muted">
                    {categories[appeal.category]}. {team.get(appeal.created_by) ?? "A former colleague"}, {day(appeal.decision_at)}.
                    {appeal.ends_at ? ` Until ${day(appeal.ends_at)}.` : ""}
                  </p>
                  <p className="mt-3 max-w-prose">{appeal.member_message}</p>
                  <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
                    {mayDecide && !own ? (
                      <StaffDialog label="Decide" variant="primary" title="Decide this appeal" description="Read the case and the evidence first." action={decideAppeal} values={{ appeal: appeal.id, member: appeal.user_id }} confirm="Send the decision" done="Decided, and the member has been told.">
                        <ChoiceField name="decision" label="The first decision" empty="Choose one" options={[["uphold", "Stands"], ["overturn", "Is reversed, and any limit ends now"]]} />
                        <ReasonField name="note" label="Why" hint={`The member reads this, so write it to them, in ${languages[appeal.locale ?? "en"] ?? "English"}.`} />
                      </StaffDialog>
                    ) : (
                      <p className="type-small text-muted">{own ? "You made this decision, so somebody else has to decide the appeal." : "A safety lead or the owner decides appeals."}</p>
                    )}
                    {appeal.case_id ? <Link href={`/admin/cases/${appeal.case_id}`} className={textLink}>Read the case</Link> : null}
                  </div>
                </div>
              </li>
            );
          })}
        </Rows>
      )}
      <Section title="Decided" className="mt-16">
        <Table
          label="Decided appeals"
          empty="No appeal has been decided yet."
          columns={[{ label: "Member" }, { label: "About" }, { label: "Outcome" }, { label: "By" }, { label: "When", end: true }]}
          rows={decided.map((appeal) => ({
            key: appeal.id,
            cells: [
              <Member key="m" id={appeal.user_id} name={appeal.display_name} />,
              enforcementKinds[appeal.kind],
              <span key="o">{appealStatuses[appeal.status]}<span className="type-small block max-w-sm text-muted">{appeal.decision_note}</span></span>,
              appeal.decided_by ? (team.get(appeal.decided_by) ?? "Former colleague") : "",
              appeal.decided_at ? day(appeal.decided_at) : "",
            ],
          }))}
        />
      </Section>
    </>
  );
}
