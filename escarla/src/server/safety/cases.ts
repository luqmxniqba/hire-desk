import "server-only";
import { call, sql, type Tx } from "@/server/db";
import type { ReportCategory } from "@/lib/vocabulary";
import { alertTeam } from "./alert";

/**
 * Whatever changes what is recorded about a member takes hold of their account first, as
 * app.submit_report() does. Two such things then happen one after the other, and neither ends up
 * waiting for something the other already has.
 */
export async function holdAccount(tx: Tx, userId: string): Promise<void> {
  await tx.selectFrom("accounts").select("id").where("id", "=", userId).forNoKeyUpdate().execute();
}

/**
 * Opens a case on the system's own initiative, or adds to one already open about the same person.
 * Something graver than what was open raises it, as another report would.
 */
export async function openCase(
  tx: Tx,
  { subjectId, category, details, by }: { subjectId: string; category: ReportCategory; details: string; by?: string },
): Promise<string> {
  const priority = await call<"routine" | "urgent" | "emergency">(tx, sql`app.report_priority(${category}::app.report_category)`);
  const deadline = sql<Date>`now() + app.report_deadline(${priority}::app.priority)`;
  await holdAccount(tx, subjectId);
  const open = await tx
    .selectFrom("moderation_cases")
    .select("id")
    .where("subject_id", "=", subjectId)
    .where("status", "<>", "closed")
    // A request to take down a picture of somebody has a case of its own, with the person who asked.
    .where("remove_by", "is", null)
    .orderBy("opened_at", "desc")
    .executeTakeFirst();
  if (open) {
    const raised = await tx
      .updateTable("moderation_cases")
      .set({ priority, category, due_at: sql<Date>`least(due_at, ${deadline})` })
      .where("id", "=", open.id)
      .where("priority", "<", sql<typeof priority>`${priority}::app.priority`)
      .returning("id")
      .executeTakeFirst();
    if (raised) await tx.insertInto("case_events").values({ case_id: open.id, kind: "escalated", body: category }).execute();
    await tx.insertInto("case_events").values({ case_id: open.id, kind: "note", body: details }).execute();
    if (priority === "emergency") await alertTeam(tx, open.id, "reported", by);
    return open.id;
  }
  const { id } = await tx
    .insertInto("moderation_cases")
    .values({
      subject_id: subjectId,
      category,
      priority,
      due_at: deadline,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await tx
    .insertInto("case_events")
    .values([
      { case_id: id, kind: "opened", body: category },
      { case_id: id, kind: "note", body: details },
    ])
    .execute();
  if (priority === "emergency") await alertTeam(tx, id, "reported", by);
  return id;
}
