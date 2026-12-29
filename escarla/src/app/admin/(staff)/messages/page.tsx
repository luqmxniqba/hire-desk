import type { Metadata } from "next";
import { TimeAgo } from "@/components/ui/time-ago";
import { settleHeld } from "@/features/admin/actions";
import { HeldText } from "@/features/admin/evidence";
import { ReasonField, StaffDialog } from "@/features/admin/forms";
import { signalKinds } from "@/features/admin/labels";
import { Member, Nothing, PageTitle, Rows } from "@/features/admin/ui";
import { asStaff, sql } from "@/server/db";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Held messages" };

export default async function HeldMessagesPage() {
  const viewer = await requireStaff("cases.manage");
  const { rows, why } = await asStaff(viewer.userId, async (tx) => ({
    rows: await tx
      .selectFrom("messages as m")
      .leftJoin("profiles as p", "p.user_id", "m.sender_id")
      .select(["m.id", "m.sender_id", "m.created_at", "p.display_name"])
      .where("m.state", "=", "held")
      .orderBy("m.created_at")
      .limit(100)
      .execute(),
    // The check that stopped a message leaves an alert naming it.
    why: new Map(
      (await tx.selectFrom("risk_signals").select(["kind", sql<string | null>`detail->>'message'`.as("message")]).where("status", "=", "open").execute()).map((row) => [row.message, row.kind]),
    ),
  }));
  return (
    <>
      <PageTitle title="Held messages">
        A few messages are stopped before they’re delivered because of what they seem to say. The sender has been told theirs is being checked. The other person hasn’t been told anything.
      </PageTitle>
      {rows.length === 0 ? (
        <Nothing>No messages are being held.</Nothing>
      ) : (
        <Rows>
          {rows.map((row) => (
            <li key={row.id} className="grid gap-5 py-7">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <p>
                  From <Member id={row.sender_id} name={row.display_name} />
                  <span className="type-small block text-muted">{why.has(row.id) ? signalKinds[why.get(row.id)!] : "Stopped by an automatic check"}</span>
                </p>
                <TimeAgo at={row.created_at.toISOString()} className="type-small text-muted" />
              </div>
              {canStaff(viewer, "evidence.read") ? <div><HeldText message={row.id} /></div> : null}
              <div className="flex flex-wrap gap-2">
                <StaffDialog label="Don’t deliver" variant="danger" title="Keep this message back" description="It’s never delivered. If the sender needs a warning, give it from their account." action={settleHeld} values={{ message: row.id, decision: "withhold" }} confirm="Keep it back" tone="danger" done="The message won’t be delivered.">
                  <ReasonField />
                </StaffDialog>
                <StaffDialog label="Deliver it" title="Deliver this message" description="It arrives now, as if it had just been sent." action={settleHeld} values={{ message: row.id, decision: "deliver" }} confirm="Deliver it" done="Delivered.">
                  <ReasonField />
                </StaffDialog>
              </div>
            </li>
          ))}
        </Rows>
      )}
    </>
  );
}
