import "server-only";
import type { Tx } from "@/server/db";
import type { SignalKind } from "@/server/db/types.generated";

/**
 * Something for a person to look at. A signal never changes an account by itself. Repeats within
 * a day add to the open signal instead of filling the queue.
 */
export async function raiseSignal(
  tx: Tx,
  signal: { userId: string; kind: SignalKind; score: number; detail?: Record<string, string | number | boolean> },
): Promise<void> {
  const recent = await tx
    .selectFrom("risk_signals")
    .select(["id", "score", "detail"])
    .where("user_id", "=", signal.userId)
    .where("kind", "=", signal.kind)
    .where("status", "=", "open")
    .where("created_at", ">", new Date(Date.now() - 864e5))
    .orderBy("created_at", "desc")
    .executeTakeFirst();
  if (recent) {
    const earlier = recent.detail as Record<string, unknown>;
    const count = Number(earlier.count ?? 1) + 1;
    await tx
      .updateTable("risk_signals")
      .set({
        score: Math.min(100, Math.max(recent.score, signal.score) + 2),
        detail: JSON.stringify({ ...earlier, ...signal.detail, count }),
      })
      .where("id", "=", recent.id)
      .execute();
    return;
  }
  await tx
    .insertInto("risk_signals")
    .values({ user_id: signal.userId, kind: signal.kind, score: signal.score, detail: JSON.stringify(signal.detail ?? {}) })
    .execute();
}
