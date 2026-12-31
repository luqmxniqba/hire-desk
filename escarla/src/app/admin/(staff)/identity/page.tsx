import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "@/components/ui/notice";
import { TimeAgo } from "@/components/ui/time-ago";
import { decideVerification } from "@/features/admin/actions";
import { Due } from "@/features/admin/due";
import { ReasonField, StaffDialog } from "@/features/admin/forms";
import { failures, verificationStatuses } from "@/features/admin/labels";
import { Member, Nothing, PageTitle, Rows, Section, State, Table, textLink } from "@/features/admin/ui";
import { day } from "@/features/admin/words";
import { asStaff } from "@/server/db";
import { canStaff, requireStaff } from "@/server/staff";
import { verificationProvider } from "@/server/verification";

export const metadata: Metadata = { title: "Identity checks" };

const answer = (value: boolean | null, yes: string, no: string) => (value === null ? "Couldn’t tell" : value ? yes : no);

export default async function IdentityPage() {
  const viewer = await requireStaff("verification.read");
  const columns = ["v.id", "v.user_id", "v.status", "v.over_18", "v.photo_matched", "v.failure_code", "v.started_at", "v.decided_at", "v.case_id", "p.display_name"] as const;
  const { waiting, recent } = await asStaff(viewer.userId, async (tx) => {
    const base = () => tx.selectFrom("verifications as v").leftJoin("profiles as p", "p.user_id", "v.user_id").select([...columns]);
    return {
      waiting: await base().where("v.status", "=", "needs_review").orderBy("v.started_at").limit(100).execute(),
      recent: await base().where("v.decided_at", "is not", null).orderBy("v.decided_at", "desc").limit(20).execute(),
    };
  });
  const provider = verificationProvider();
  const mayDecide = canStaff(viewer, "verification.decide");
  return (
    <>
      <PageTitle title="Identity checks">
        A specialist checks age and identity and tells us the answer. We never receive the document. When it can’t decide, somebody here looks at what it said.
      </PageTitle>
      {!provider ? (
        <Notice tone="caution" className="mb-10" title="No specialist is connected">Members can’t verify themselves until one is. See “Identity checks” in the deployment guide.</Notice>
      ) : provider.name === "simulated" ? (
        <Notice className="mb-10" title="These checks are simulated">Nobody’s identity has been confirmed. A real specialist has to be connected before launch.</Notice>
      ) : null}
      {waiting.length === 0 ? (
        <Nothing>No checks are waiting.</Nothing>
      ) : (
        <Rows>
          {waiting.map((check) => (
            <li key={check.id} className="grid gap-x-8 gap-y-4 py-6 md:grid-cols-[minmax(0,1fr)_auto]">
              <div>
                <p className="font-medium"><Member id={check.user_id} name={check.display_name} /></p>
                <p className="mt-1">
                  {(check.failure_code && failures[check.failure_code]) || "The specialist asked for a second look"}.
                  {check.case_id ? <> Asked for in <Link href={`/admin/cases/${check.case_id}`} className={textLink}>a case about them</Link>, so read that first.</> : null}
                </p>
                <p className="type-small mt-1 text-muted">
                  {answer(check.over_18, "Over 18", "Under 18")} · {answer(check.photo_matched, "Live picture matched", "Live picture didn’t match")} · <Due at={new Date(check.started_at.getTime() + 864e5).toISOString()} />
                </p>
              </div>
              {mayDecide ? (
                <div className="flex flex-wrap content-start gap-2">
                  <StaffDialog label="Confirm" variant="primary" title="Confirm their identity" description="Only if the specialist’s own record satisfies you. The mark appears on their profile." action={decideVerification} values={{ verification: check.id, member: check.user_id, decision: "approve" }} confirm="Confirm it" done="Confirmed, and the member has been told.">
                    <ReasonField name="note" />
                  </StaffDialog>
                  <StaffDialog label="Decline" title="Decline this check" description="They’re told, and can try again straight away." action={decideVerification} values={{ verification: check.id, member: check.user_id, decision: "decline" }} confirm="Decline it" tone="danger" done="Declined, and the member has been told.">
                    <ReasonField name="note" />
                  </StaffDialog>
                </div>
              ) : null}
            </li>
          ))}
        </Rows>
      )}
      <Section title="Decided lately" className="mt-16">
        <Table
          label="Identity checks decided lately"
          empty="Nothing has been decided yet."
          columns={[{ label: "Member" }, { label: "Result" }, { label: "Why" }, { label: "When", end: true }]}
          rows={recent.map((check) => ({
            key: check.id,
            cells: [
              <Member key="m" id={check.user_id} name={check.display_name} />,
              <State key="s" tone={check.status === "verified" ? "positive" : "neutral"}>{verificationStatuses[check.status]}</State>,
              <span key="w" className="text-muted">{check.failure_code ? (failures[check.failure_code] ?? "Other") : "Over 18, and the picture matched"}</span>,
              check.decided_at ? <TimeAgo key="t" at={check.decided_at.toISOString()} /> : day(check.started_at),
            ],
          }))}
        />
      </Section>
    </>
  );
}
