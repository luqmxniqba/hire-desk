import type { Metadata } from "next";
import Link from "next/link";
import { Due } from "@/features/admin/due";
import { caseStatuses, categories } from "@/features/admin/labels";
import { news } from "@/features/admin/queues";
import { Nothing, PageTitle, PriorityState, Rows, State, Views } from "@/features/admin/ui";
import { day, plural } from "@/features/admin/words";
import { asStaff, sql } from "@/server/db";
import { removalDue } from "@/server/safety/removal";
import { requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Cases" };

export default async function CasesPage({ searchParams }: PageProps<"/admin/cases">) {
  const viewer = await requireStaff("reports.read");
  const asked = String((await searchParams).view ?? "open");
  const view = ["open", "mine", "closed"].includes(asked) ? asked : "open";
  const { rows, counts, team } = await asStaff(viewer.userId, async (tx) => {
    let query = tx
      .selectFrom("moderation_cases as c")
      .leftJoin("profiles as p", "p.user_id", "c.subject_id")
      .select(["c.id", "c.reference", "c.subject_id", "c.category", "c.priority", "c.status", "c.assigned_to", "c.opened_at", "c.due_at", "c.closed_at", "p.display_name"])
      .select((eb) => eb.selectFrom("reports").select(({ fn }) => fn.countAll<number>().as("n")).whereRef("reports.case_id", "=", "c.id").as("reports"))
      .select([news.as("news"), removalDue.as("removal")])
      .limit(100);
    if (view === "closed") query = query.where("c.status", "=", "closed").orderBy("c.closed_at", "desc");
    else {
      query = query.where("c.status", "<>", "closed").orderBy(sql`array_position(array['emergency','urgent','routine']::app.priority[], c.priority)`).orderBy("c.due_at");
      if (view === "mine") query = query.where("c.assigned_to", "=", viewer.userId);
    }
    const tally = await tx
      .selectFrom("moderation_cases")
      .select(({ fn }) => [
        fn.countAll<number>().filterWhere("status", "<>", "closed").as("open"),
        fn.countAll<number>().filterWhere("status", "<>", "closed").filterWhere("assigned_to", "=", viewer.userId).as("mine"),
      ])
      .executeTakeFirstOrThrow();
    return { rows: await query.execute(), counts: tally, team: new Map((await tx.selectFrom("staff").select(["user_id", "display_name"]).execute()).map((row) => [row.user_id, row.display_name])) };
  });
  return (
    <>
      <PageTitle title="Cases">Every report about the same person is gathered into one case, with a deadline for the first response.</PageTitle>
      <Views flush
        label="Cases"
        items={[
          { href: "/admin/cases", label: "Open", count: Number(counts.open), current: view === "open" },
          { href: "/admin/cases?view=mine", label: "Mine", count: Number(counts.mine), current: view === "mine" },
          { href: "/admin/cases?view=closed", label: "Closed", current: view === "closed" },
        ]}
      />
      {rows.length === 0 ? (
        <Nothing flush>{view === "mine" ? "You haven’t taken any cases." : view === "closed" ? "No case has been closed yet." : "No open cases."}</Nothing>
      ) : (
        <Rows flush>
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={`/admin/cases/${row.id}`} className="group grid gap-x-8 gap-y-1 py-5 md:grid-cols-[8rem_minmax(0,1fr)_auto] md:items-baseline">
                <PriorityState value={row.priority} />
                <span className="min-w-0">
                  <span className="block font-medium underline-offset-4 group-hover:underline">{categories[row.category]}</span>
                  <span className="type-small block text-muted">
                    {[row.display_name ?? (row.subject_id ? "A member" : "Nobody named"), row.reference, plural(Number(row.reports ?? 0), "report"), row.assigned_to ? `With ${team.get(row.assigned_to) ?? "a colleague"}` : "Not taken"].join(" · ")}
                  </span>
                </span>
                <span className="type-small flex items-baseline gap-5 md:justify-end">
                  {row.removal ? <span>Take down: <Due at={new Date(row.removal).toISOString()} /></span> : null}
                  {row.news ? <State tone="caution">{row.news === "replied" ? "New message" : "Check answered"}</State> : null}
                  <State tone={row.status === "escalated" ? "danger" : "neutral"}>{caseStatuses[row.status]}</State>
                  {row.status === "closed" ? <span className="text-muted">{row.closed_at ? day(row.closed_at) : ""}</span> : row.removal ? null : row.status === "open" ? <Due at={new Date(row.due_at).toISOString()} /> : <span className="text-muted">Answered</span>}
                </span>
              </Link>
            </li>
          ))}
        </Rows>
      )}
    </>
  );
}
