import type { Metadata } from "next";
import { decideRefund } from "@/features/admin/actions";
import { Due } from "@/features/admin/due";
import { ReasonField, StaffDialog } from "@/features/admin/forms";
import { intervals, languages, planNames, refundKinds, refundStatuses } from "@/features/admin/labels";
import { Member, Nothing, PageTitle, Quote, Rows, Section, Table } from "@/features/admin/ui";
import { day, money } from "@/features/admin/words";
import type { Plan } from "@/lib/vocabulary";
import { asStaff } from "@/server/db";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Refunds" };

export default async function RefundsPage() {
  const viewer = await requireStaff("billing.read");
  const { waiting, decided } = await asStaff(viewer.userId, async (tx) => {
    const base = () =>
      tx
        .selectFrom("refund_requests as r")
        .innerJoin("payments as pay", "pay.id", "r.payment_id")
        .leftJoin("profiles as p", "p.user_id", "r.user_id")
        .leftJoin("accounts as a", "a.id", "r.user_id")
        .select([
          "r.id", "r.user_id", "r.kind", "r.amount_minor", "r.reason", "r.status", "r.created_at", "r.due_at", "r.decided_at", "r.decision_note",
          "pay.invoice_number", "pay.currency", "pay.amount_minor as paid", "pay.plan_slug", "pay.billing_interval", "pay.created_at as paid_at", "p.display_name", "a.locale",
        ]);
    return {
      waiting: await base().where("r.status", "=", "submitted").orderBy("r.due_at").execute(),
      decided: await base().where("r.status", "<>", "submitted").orderBy("r.decided_at", "desc").limit(30).execute(),
    };
  });
  const named = canStaff(viewer, "members.read");
  const mayDecide = canStaff(viewer, "billing.refund");
  return (
    <>
      <PageTitle title="Refunds">
        Refunds inside the first 14 days happen by themselves, because they’re a legal right. What reaches this page needs a person, and an answer within 14 days.
      </PageTitle>
      {waiting.length === 0 ? (
        <Nothing>No refund requests are waiting.</Nothing>
      ) : (
        <Rows>
          {waiting.map((row) => {
            const language = row.locale ? ` in ${languages[row.locale] ?? "English"}` : "";
            return (
              <li key={row.id} className="grid gap-x-12 gap-y-5 py-7 md:grid-cols-[minmax(0,1fr)_auto]">
                <div>
                  <p>
                    <span className="text-[1.375rem] font-medium">{money(row.amount_minor, row.currency)}</span>
                    <span className="ms-3">{refundKinds[row.kind]}</span>
                  </p>
                  <p className="type-small mt-1 text-muted">
                    <Member id={row.user_id} name={named ? row.display_name : undefined} link={named} /> · {planNames[row.plan_slug as Plan]}, {intervals[row.billing_interval].toLowerCase()} · {row.invoice_number}, paid {day(row.paid_at)} · <Due at={row.due_at.toISOString()} />
                  </p>
                  {row.reason ? <Quote className="mt-4">{row.reason}</Quote> : null}
                </div>
                {mayDecide ? (
                  <div className="flex flex-wrap content-start gap-2">
                    <StaffDialog label="Refund" variant="primary" title={`Refund ${money(row.amount_minor, row.currency)}`} description="It goes back the way it was paid, straight away." action={decideRefund} values={{ refund: row.id, decision: "approve" }} confirm="Refund it" done="Refunded, and the member has been told.">
                      <ReasonField name="note" label="Note to the member" hint={`They read this${language}. It’s kept with the payment too.`} />
                    </StaffDialog>
                    {row.kind === "cooling_off" ? null : (
                      <StaffDialog label="Decline" title="Decline this refund" action={decideRefund} values={{ refund: row.id, decision: "decline" }} confirm="Decline it" tone="danger" done="Declined, and the member has been told.">
                        <ReasonField name="note" label="Why, for the member" hint={`They read this${language}. Say what they can do instead, if there’s anything.`} />
                      </StaffDialog>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </Rows>
      )}
      <Section title="Decided" className="mt-16">
        <Table
          label="Decided refunds"
          empty="No refund has been decided yet."
          columns={[{ label: "Invoice" }, { label: "Outcome" }, { label: "Note" }, { label: "When" }, { label: "Amount", end: true }]}
          rows={decided.map((row) => ({
            key: row.id,
            cells: [row.invoice_number, refundStatuses[row.status], <span key="n" className="block max-w-sm text-muted">{row.decision_note}</span>, row.decided_at ? day(row.decided_at) : day(row.created_at), money(row.amount_minor, row.currency)],
          }))}
        />
      </Section>
    </>
  );
}
