import "server-only";
import type { CaseFacts } from "@/server/assist/moderation";
import { asStaff } from "@/server/db";
import type { Viewer } from "@/server/viewer";
import { categories, enforcementKinds, signalKinds, sources } from "./labels";

/** What is on record about a case, without a name, an address or the text of any message. */
export async function caseFacts(viewer: Viewer, id: string): Promise<CaseFacts | null> {
  return asStaff(viewer.userId, async (tx) => {
    const item = await tx.selectFrom("moderation_cases").select(["subject_id", "category"]).where("id", "=", id).executeTakeFirst();
    if (!item) return null;
    const subject = item.subject_id;
    const reports = await tx.selectFrom("reports").select(["category", "source", "details", "created_at", "reporter_id"]).where("case_id", "=", id).orderBy("created_at").execute();
    const signals = subject
      ? await tx.selectFrom("risk_signals").select(["kind", "score"]).where("user_id", "=", subject).where("status", "=", "open").orderBy("score", "desc").execute()
      : [];
    const decisions = subject
      ? await tx.selectFrom("enforcement_actions").select(["kind", "category", "created_at"]).where("user_id", "=", subject).orderBy("created_at", "desc").limit(6).execute()
      : [];
    const account = subject ? await tx.selectFrom("accounts").select("created_at").where("id", "=", subject).executeTakeFirst() : undefined;
    const seen: (string | null)[] = [];
    return {
      category: categories[item.category],
      reports: reports.map((report) => {
        const before = report.reporter_id ? seen.indexOf(report.reporter_id) : -1;
        seen.push(report.reporter_id);
        return {
          category: categories[report.category],
          source: sources[report.source] ?? report.source,
          details: report.details,
          hoursAgo: Math.round((Date.now() - report.created_at.getTime()) / 360_000) / 10,
          ...(before >= 0 ? { sameReporterAs: before + 1 } : {}),
        };
      }),
      signals: signals.map(({ kind, score }) => ({ kind: signalKinds[kind], score })),
      decisions: decisions.map((decision) => `${enforcementKinds[decision.kind].toLowerCase()} for ${categories[decision.category].toLowerCase()}, ${Math.round((Date.now() - decision.created_at.getTime()) / 864e5)} days ago`),
      accountAgeDays: account ? Math.floor((Date.now() - account.created_at.getTime()) / 864e5) : 0,
      evidenceKept: reports.filter((report) => report.source === "message" || report.source === "photo").length,
    };
  });
}
