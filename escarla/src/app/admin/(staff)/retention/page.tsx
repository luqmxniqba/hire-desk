import type { Metadata } from "next";
import { setRetention } from "@/features/admin/actions";
import { PreviewRetention } from "@/features/admin/audit-check";
import { ReasonField, StaffDialog, TextField } from "@/features/admin/forms";
import { PageTitle, Section, Table } from "@/features/admin/ui";
import { count, moment, plural } from "@/features/admin/words";
import { spanOf } from "@/lib/span";
import { asStaff } from "@/server/db";
import { requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Retention" };

const names: Record<string, string> = {
  abandoned_registrations: "Unfinished registrations", ended_conversations: "Conversations that have ended", expired_messages: "Messages past a member’s own limit",
  opened_pictures: "Pictures shared to open once", account_activity: "Account activity", notifications: "Notifications", unsuccessful_verifications: "Identity checks that didn’t succeed",
  closed_reports: "Closed reports and their evidence", support_requests: "Resolved support requests", active_days: "Days each member was active", email_outbox: "Records of email sent",
  authority_hold: "Everything about somebody we reported", authority_reports: "Reports to the authorities", taken_down: "Intimate pictures taken down", removed_pictures: "Fingerprints of pictures taken down",
  audit_log: "The audit log", payment_records: "Payment records", kept_conversations: "Conversations kept for a case that no longer needs them", deleted_accounts: "Accounts whose deletion is due", accounts: "Accounts whose deletion is due",
};
/** What the name alone doesn't say. */
const notes: Record<string, string> = {
  abandoned_registrations: "", notifications: "", email_outbox: "",
  ended_conversations: "So that either person can still report them", account_activity: "Sign-ins and security changes, as the member sees them",
  unsuccessful_verifications: "The outcome only. No documents are held", closed_reports: "Counted from the day the case closed", support_requests: "Counted from the day they were resolved",
  authority_hold: "From the day the police or the National Crime Agency were told", authority_reports: "Who was told, when, and their reference",
  taken_down: "Nobody can see them, and then the file goes for good", removed_pictures: "No picture can be rebuilt from them", active_days: "For counting active members", audit_log: "What staff did, and why", payment_records: "Kept for tax, even after an account closes",
};
// Written the way the privacy policy writes it.
const span = (days: number) => {
  const { unit, count } = spanOf(days);
  return plural(count, unit === "years" ? "year" : "day");
};

export default async function RetentionPage() {
  const viewer = await requireStaff("retention.manage");
  const { policies, runs } = await asStaff(viewer.userId, async (tx) => ({
    policies: await tx.selectFrom("retention_policies").selectAll().orderBy("retain_days").execute(),
    runs: await tx.selectFrom("retention_runs").selectAll().where("dry_run", "=", false).orderBy("id", "desc").limit(10).execute(),
  }));
  return (
    <>
      <PageTitle title="Retention">
        How long each kind of record is kept before it’s deleted for good. The privacy policy quotes these figures, so it changes with them.
      </PageTitle>
      <Table
        label="Retention"
        columns={[{ label: "What", className: "sm:min-w-64" }, { label: "Kept for" }, { label: "Why it’s kept", className: "sm:min-w-64" }, { label: "Change", end: true, action: true }]}
        rows={policies.map((policy) => ({
          key: policy.key,
          cells: [
            <span key="n"><span className="font-medium">{names[policy.key] ?? policy.key}</span><span className="type-small block text-muted empty:hidden">{notes[policy.key] ?? policy.description}</span></span>,
            <span key="d" className="whitespace-nowrap">{span(policy.retain_days)}</span>,
            <span key="b" className="text-muted">{policy.basis}</span>,
            <StaffDialog key="e" label="Edit" variant="quiet" className="h-8" title={names[policy.key] ?? policy.key} description="A shorter period deletes what is already older on the next run, and it can’t be brought back." action={setRetention} values={{ key: policy.key }} confirm="Save" done="Saved.">
              <TextField
                name="days"
                label="Days to keep it"
                hint={policy.least_days ? `The law asks for at least ${plural(policy.least_days, "day")}.` : undefined}
                type="number"
                inputMode="numeric"
                min={policy.least_days ?? 1}
                max={3650}
                defaultValue={policy.retain_days}
              />
              <ReasonField hint="Kept in the audit log. If the law decides the period, say which one." />
            </StaffDialog>,
          ],
        }))}
      />
      <div className="mt-16 grid gap-x-12 gap-y-14 lg:grid-cols-2">
        <Section title="Before the next run">
          <PreviewRetention names={names} />
        </Section>
        <Section title="Past runs">
          {runs.length === 0 ? (
            <p className="text-muted">It hasn’t run yet.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {runs.map((run) => {
                const total = Object.values((run.results ?? {}) as Record<string, number>).reduce((sum, value) => sum + Number(value), 0);
                return (
                  <li key={run.id} className="flex justify-between gap-6 py-2.5">
                    <span>{moment(run.started_at)}</span>
                    <span className="figures-tabular text-muted">{total === 0 ? "Nothing to delete" : `${count(total)} deleted`}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
