import "server-only";
import { call, sql, type Tx } from "@/server/db";
import type { ReportCategory } from "@/lib/vocabulary";
import { alertTeam } from "./alert";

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
  const open = await tx
    .selectFrom("moderation_cases")
    .select("id")
    .where("subject_id", "=", subjectId)
    .where("status", "<>", "closed")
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
