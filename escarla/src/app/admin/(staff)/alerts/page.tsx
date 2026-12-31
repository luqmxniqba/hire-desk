import type { Metadata } from "next";
import { TimeAgo } from "@/components/ui/time-ago";
import { caseFromSignal, reviewSignal } from "@/features/admin/actions";
import { ReasonField, StaffDialog } from "@/features/admin/forms";
import { signalKinds } from "@/features/admin/labels";
import { signalDetail } from "@/features/admin/particulars";
import { Member, Nothing, PageTitle, Rows, Views } from "@/features/admin/ui";
import { asStaff } from "@/server/db";
import type { SignalKind } from "@/server/db/types.generated";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Alerts" };

const meaning: Record<SignalKind, string> = {
  payment_solicitation: "Wrote about money in return for meeting, or asked for some.",
  duplicate_photo: "A photograph here is almost identical to one on another account.",
  removed_picture: "Tried to upload an intimate picture that we’d taken down. It was refused.",
  velocity: "Did a great deal in a short time, more than people usually do by hand.",
  copied_messages: "Sent the same words to several people.",
  suspicious_link: "Shared a link that looks like a trick.",
  off_platform_pressure: "Pressed somebody to move to another app straight away.",
  possible_minor: "Something they wrote, or their identity check, suggests an age under 18.",
  coercive_language: "Wrote something that reads as a threat.",
  profile_text: "Tried to put something in their profile that we don’t allow.",
};

export default async function AlertsPage({ searchParams }: PageProps<"/admin/alerts">) {
  const viewer = await requireStaff("risk.read");
  const view = (await searchParams).view === "settled" ? "settled" : "open";
  const { rows, open } = await asStaff(viewer.userId, async (tx) => {
    const base = tx
      .selectFrom("risk_signals as s")
      .leftJoin("profiles as p", "p.user_id", "s.user_id")
      .select(["s.id", "s.user_id", "s.kind", "s.score", "s.detail", "s.status", "s.created_at", "s.reviewed_at", "p.display_name"])
      .limit(100);
    return {
      rows: await (view === "open" ? base.where("s.status", "=", "open").orderBy("s.score", "desc") : base.where("s.status", "<>", "open").orderBy("s.reviewed_at", "desc")).execute(),
      open: Number((await tx.selectFrom("risk_signals").select(({ fn }) => fn.countAll<number>().as("n")).where("status", "=", "open").executeTakeFirstOrThrow()).n),
    };
  });
  const mayManage = canStaff(viewer, "risk.manage");
  const mayOpen = canStaff(viewer, "cases.manage");
  return (
    <>
      <PageTitle title="Alerts">Patterns worth a look, strongest first. An alert never changes an account by itself, and plenty turn out to be nothing.</PageTitle>
      <Views flush label="Alerts" items={[{ href: "/admin/alerts", label: "Open", count: open, current: view === "open" }, { href: "/admin/alerts?view=settled", label: "Settled", current: view === "settled" }]} />
      {rows.length === 0 ? (
        <Nothing flush>{view === "open" ? "No alerts are open." : "Nothing has been settled yet."}</Nothing>
      ) : (
        <Rows flush>
          {rows.map((row) => {
            const more = signalDetail(row.detail);
            return (
              <li key={row.id} className="grid gap-x-8 gap-y-4 py-6 md:grid-cols-[4rem_minmax(0,1fr)_auto]">
                <p className="leading-tight">
                  <span className="figures-tabular text-[1.375rem] font-medium">{row.score}</span>
                  <span className="type-caption block text-muted">of 100</span>
                </p>
                <div className="min-w-0">
                  <p className="font-medium">{signalKinds[row.kind]}</p>
                  <p className="mt-0.5 max-w-prose">{meaning[row.kind]}</p>
                  <p className="type-small mt-1.5 text-muted">
                    <Member id={row.user_id} name={row.display_name} /> · <TimeAgo at={row.created_at.toISOString()} />
                    {more ? ` · ${more}` : ""}
                  </p>
                </div>
                {row.status !== "open" ? (
                  <p className="type-small text-muted">{row.status === "actioned" ? "Acted on" : "Dismissed"}</p>
                ) : (
                  <div className="flex flex-wrap content-start gap-2">
                    {mayOpen ? (
                      <StaffDialog label="Open a case" title="Open a case" description="It joins any case already open about this member." action={caseFromSignal} values={{ signal: row.id }} confirm="Open it" done="A case is open.">
                        <ReasonField name="note" label="What needs looking at" hint="The first note on the case." />
                      </StaffDialog>
                    ) : null}
                    {mayManage ? (
                      <StaffDialog label="Dismiss" variant="quiet" title="Dismiss this alert" action={reviewSignal} values={{ signal: row.id, status: "dismissed" }} confirm="Dismiss it" done="Dismissed.">
                        <ReasonField name="note" />
                      </StaffDialog>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </Rows>
      )}
    </>
  );
}
