import type { Metadata } from "next";
import { TimeAgo } from "@/components/ui/time-ago";
import { FindMember } from "@/features/admin/find-member";
import { accountStatuses, languages } from "@/features/admin/labels";
import { Member, Pages, PageTitle, State, Table, Views, type Tone } from "@/features/admin/ui";
import { day } from "@/features/admin/words";
import { asStaff } from "@/server/db";
import type { AccountStatus } from "@/server/db/types.generated";
import { requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Members" };

const views: Record<string, { label: string; statuses: AccountStatus[] | null }> = {
  all: { label: "Everyone", statuses: null },
  joining: { label: "Registering", statuses: ["onboarding"] },
  limited: { label: "Limited or suspended", statuses: ["restricted", "suspended"] },
  closed: { label: "Closed by us", statuses: ["banned"] },
  leaving: { label: "Being deleted", statuses: ["deletion_scheduled"] },
};
const toneOf: Partial<Record<AccountStatus, Tone>> = { active: "positive", restricted: "caution", suspended: "danger", banned: "danger" };
const size = 30;

export default async function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  const viewer = await requireStaff("members.read");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 60) : "";
  const view = typeof params.view === "string" && params.view in views ? params.view : "all";
  const page = Math.max(1, Number(params.page) || 1);
  const rows = await asStaff(viewer.userId, (tx) => {
    let query = tx
      .selectFrom("accounts as a")
      .leftJoin("profiles as p", "p.user_id", "a.id")
      .select(["a.id", "a.status", "a.locale", "a.created_at", "a.last_active_at", "a.is_demo", "p.display_name"])
      // Colleagues have accounts too, but they are listed under Staff unless they have a profile.
      .where((eb) => eb.or([eb("p.user_id", "is not", null), eb.not(eb.exists(eb.selectFrom("staff as s").select("s.user_id").whereRef("s.user_id", "=", "a.id")))]))
      .orderBy("a.created_at", "desc")
      .limit(size + 1)
      .offset((page - 1) * size);
    if (q) query = query.where("p.display_name", "ilike", `%${q.replace(/[\\%_]/g, "\\$&")}%`);
    const { statuses } = views[view]!;
    if (statuses) query = query.where("a.status", "in", statuses);
    return query.execute();
  });
  const address = (to: number) => `/admin/members?${new URLSearchParams({ ...(view !== "all" ? { view } : {}), ...(q ? { q } : {}), page: String(to) })}`;
  return (
    <>
      <PageTitle title="Members" aside={<FindMember initial={q} />}>
        What you need to help somebody, and no more. Email addresses and dates of birth stay hidden until you say why you need them.
      </PageTitle>
      <Views label="Members" items={Object.entries(views).map(([key, { label }]) => ({ href: key === "all" ? "/admin/members" : `/admin/members?view=${key}`, label, current: view === key && !q }))} />
      <Table
        label="Members"
        empty={q ? `Nobody is called “${q}”.` : "Nobody here."}
        columns={[{ label: "Name" }, { label: "Account" }, { label: "Language" }, { label: "Joined" }, { label: "Last here", end: true }]}
        rows={rows.slice(0, size).map((row) => ({
          key: row.id,
          cells: [
            <Member key="n" id={row.id} name={row.display_name} />,
            <State key="s" tone={toneOf[row.status]}>{accountStatuses[row.status]}</State>,
            languages[row.locale] ?? row.locale,
            day(row.created_at),
            row.last_active_at ? <TimeAgo key="l" at={row.last_active_at.toISOString()} /> : "Never",
          ],
        }))}
      />
      <Pages newer={page > 1 ? address(page - 1) : null} older={rows.length > size ? address(page + 1) : null} />
    </>
  );
}
