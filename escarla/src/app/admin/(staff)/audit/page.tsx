import type { Metadata } from "next";
import { CheckAudit } from "@/features/admin/audit-check";
import { auditActions, shortId } from "@/features/admin/labels";
import { auditDetail } from "@/features/admin/particulars";
import { Member, Pages, PageTitle, Table, Views } from "@/features/admin/ui";
import { moment } from "@/features/admin/words";
import { asStaff } from "@/server/db";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Audit log" };

const views: Record<string, { label: string; prefixes: string[] | null }> = {
  all: { label: "Everything", prefixes: null },
  private: { label: "Private things opened", prefixes: ["evidence.", "message.opened", "photo.opened", "member.contact_revealed", "member.looked_up"] },
  decisions: { label: "Decisions about members", prefixes: ["member.warning", "member.restriction", "member.suspension", "member.ban", "member.reinstatement", "appeal.", "verification.", "photo.approved", "photo.rejected"] },
  settings: { label: "Prices, staff and retention", prefixes: ["pricing.", "promotion.", "staff.", "retention.changed", "refund.", "spend."] },
};
const size = 50;

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const viewer = await requireStaff("audit.read");
  const params = await searchParams;
  const view = typeof params.view === "string" && params.view in views ? params.view : "all";
  const before = Number(params.before) || null;
  const { rows, team, names } = await asStaff(viewer.userId, async (tx) => {
    let query = tx.selectFrom("audit_log").select(["id", "position", "occurred_at", "actor_id", "actor_kind", "action", "target_type", "target_id", "reason", "metadata"]).orderBy("position", "desc").limit(size + 1);
    if (before) query = query.where("position", "<", before);
    const { prefixes } = views[view]!;
    if (prefixes) query = query.where((eb) => eb.or(prefixes.map((prefix) => eb("action", "like", `${prefix}%`))));
    const found = await query.execute();
    const members = [...new Set(found.filter((row) => row.target_type === "member" && row.target_id).map((row) => row.target_id!))];
    return {
      rows: found,
      team: new Map((await tx.selectFrom("staff").select(["user_id", "display_name"]).execute()).map((row) => [row.user_id, row.display_name])),
      names: new Map(members.length > 0 && canStaff(viewer, "members.read") ? (await tx.selectFrom("profiles").select(["user_id", "display_name"]).where("user_id", "in", members).execute()).map((row) => [row.user_id, row.display_name]) : []),
    };
  });
  const shown = rows.slice(0, size);
  const kinds: Record<string, string> = { case: "Case", report: "Report", message: "Message", photo: "Photograph", ticket: "Request", plan: "Plan", promotion: "Offer", payment: "Payment", policy: "Policy", staff: "Staff", signal: "Alert", month: "Month", enforcement: "Decision" };
  const address = (position: number) => `/admin/audit?${new URLSearchParams({ ...(view !== "all" ? { view } : {}), before: String(position) })}`;
  return (
    <>
      <PageTitle title="Audit log" aside={<CheckAudit />}>
        What staff and the system have done, and why. Entries can’t be edited or removed, and each one is sealed to the one before it.
      </PageTitle>
      <Views label="Audit log" items={Object.entries(views).map(([key, { label }]) => ({ href: key === "all" ? "/admin/audit" : `/admin/audit?view=${key}`, label, current: key === view }))} />
      <Table
        label="Audit log"
        empty="Nothing here yet."
        columns={[{ label: "When" }, { label: "Who" }, { label: "What" }, { label: "About" }, { label: "Why", className: "sm:min-w-56" }]}
        rows={shown.map((row) => {
          const extra = auditDetail(row.action, row.metadata);
          return {
            key: String(row.id),
            cells: [
              <span key="t" className="type-small whitespace-nowrap text-muted">{moment(row.occurred_at)}</span>,
              row.actor_kind === "system" ? "The system" : row.actor_id ? (team.get(row.actor_id) ?? "A former colleague") : "A member",
              auditActions[row.action] ?? row.action,
              row.target_type === "member" && row.target_id ? (
                <Member key="m" id={row.target_id} name={names.get(row.target_id) ?? null} link={names.has(row.target_id)} />
              ) : row.target_type === "staff" && row.target_id ? (
                (team.get(row.target_id) ?? "A former colleague")
              ) : row.target_type ? (
                `${kinds[row.target_type] ?? row.target_type} ${row.target_id && /^[0-9a-f-]{36}$/.test(row.target_id) ? shortId(row.target_id) : (row.target_id ?? "")}`
              ) : (
                ""
              ),
              row.reason || extra ? <span key="w">{row.reason}{extra ? <span className="type-small block text-muted">{extra}</span> : null}</span> : "",
            ],
          };
        })}
      />
      <Pages newer={before ? `/admin/audit${view !== "all" ? `?view=${view}` : ""}` : null} older={rows.length > size ? address(Number(shown.at(-1)!.position)) : null} />
    </>
  );
}
