import "server-only";
import { call, sql, type Tx } from "@/server/db";
import type { ReportCategory } from "@/lib/vocabulary";

/** Opens a case on the system's own initiative, or adds to one already open about the same person. */
export async function openCase(
  tx: Tx,
  { subjectId, category, details }: { subjectId: string; category: ReportCategory; details: string },
): Promise<string> {
  const open = await tx
    .selectFrom("moderation_cases")
    .select("id")
    .where("subject_id", "=", subjectId)
    .where("status", "<>", "closed")
    .executeTakeFirst();
  if (open) {
    await tx.insertInto("case_events").values({ case_id: open.id, kind: "note", body: details }).execute();
    return open.id;
  }
  const priority = await call<"routine" | "urgent" | "emergency">(tx, sql`app.report_priority(${category}::app.report_category)`);
  const { id } = await tx
    .insertInto("moderation_cases")
    .values({
      subject_id: subjectId,
      category,
      priority,
      due_at: sql<Date>`now() + app.report_deadline(${priority}::app.priority)`,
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
  return id;
}
