import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { demonstrationPassword } from "@/features/settings/facts";
import { Part, rows } from "@/features/settings/part";
import { ChangePassword, Devices, TwoStep } from "@/features/settings/security-settings";
import { regionalFormat } from "@/i18n/format";
import { describeDevice } from "@/lib/device";
import { privateMetadata } from "@/lib/seo";
import { asMember, asSystem, call, rowsOf, sql } from "@/server/db";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.sections.security");
  return { ...privateMetadata, title: t("title") };
}

type SessionRow = { id: string; created_at: Date; last_seen_at: Date; user_agent: string | null };

export default async function SecurityPage({ searchParams }: PageProps<"/[locale]/settings/security">) {
  const viewer = await requireViewer();
  const t = await getTranslations("settings");
  const format = regionalFormat(await getLocale());
  const { sessions, activity } = await asMember(viewer.userId, async (tx) => ({
    sessions: await rowsOf<SessionRow>(tx, sql`app.my_sessions()`),
    activity: await tx.selectFrom("account_activity").select(["id", "kind", "device", "occurred_at"]).orderBy("occurred_at", "desc").limit(20).execute(),
  }));
  // Members can't read the codes table, not even their own rows: only how many are left.
  const { codes, kept } = await asSystem(async (tx) => ({
    codes: await call<number>(tx, sql`(select count(*)::integer from app.recovery_codes where user_id = ${viewer.userId}::uuid and used_at is null)`),
    kept: await call<number>(tx, sql`app.retention_days('account_activity')`),
  }));
  const demo = demonstrationPassword(viewer);
  return (
    <>
      <PageHeader title={t("sections.security.title")} back="/settings" />
      <TwoStep on={viewer.hasSecondFactor} codesLeft={codes} demo={demo} staff={(await searchParams).staff !== undefined || viewer.staff !== null} />
      <ChangePassword demo={demo} />
      <Devices
        devices={sessions.map((session) => ({
          id: session.id,
          name: describeDevice(session.user_agent) || "–",
          seen: new Date(session.last_seen_at).toISOString(),
          current: session.id === viewer.sessionId,
        }))}
      />
      <Part title={t("security.activity.title")} body={t("security.activity.body", { days: kept })}>
        {activity.length === 0 ? (
          <p className="text-muted">{t("security.activity.none")}</p>
        ) : (
          <ul className={rows}>
            {activity.map((entry) => (
              <li key={entry.id} className="grid gap-x-6 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto]">
                <span>
                  {t(`security.activity.kinds.${entry.kind as "signed_in"}`)}
                  {entry.device ? <span className="text-muted"> · {entry.device}</span> : null}
                </span>
                <time dateTime={new Date(entry.occurred_at).toISOString()} className="type-small figures-tabular text-muted">
                  {format.dateTime(new Date(entry.occurred_at), "moment")}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Part>
    </>
  );
}
