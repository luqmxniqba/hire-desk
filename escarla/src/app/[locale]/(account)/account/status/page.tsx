import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { AppealForm, KeepAccountButton, ResumeButton } from "@/features/account/status-actions";
import { CancelButton, RefundButton } from "@/features/billing/manage";
import { DeleteAccount } from "@/features/settings/account-settings";
import { DownloadData } from "@/features/settings/data-settings";
import { demonstrationPassword, graceDays } from "@/features/settings/facts";
import { Part } from "@/features/settings/part";
import { regionalFormat } from "@/i18n/format";
import { formatMoney } from "@/lib/money";
import { privateMetadata } from "@/lib/seo";
import { readMembership } from "@/server/billing/membership";
import { coolingOffRefund } from "@/server/billing/service";
import { asMember } from "@/server/db";
import { verificationProvider, verificationState } from "@/server/verification";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.accountStatus");
  return { ...privateMetadata, title: t("title") };
}

/** Where every decision about an account is explained and can be questioned. */
export default async function StatusPage() {
  const viewer = await requireViewer({ allow: ["paused", "suspended", "banned", "deletion_scheduled"] });
  const locale = await getLocale();
  const t = await getTranslations("app.accountStatus");
  const b = await getTranslations("billing.cancel");
  const format = regionalFormat(locale);
  const date = (at: Date | string) => format.dateTime(new Date(at), "day");
  // In a headline a date stays on one line.
  const whole = (at: Date | string) => date(at).replaceAll(" ", "\u00a0");

  const { decisions, appeals, membership, refund, withdrawn } = await asMember(viewer.userId, async (tx) => {
    const current = await readMembership(tx, viewer.userId);
    const consent = await tx
      .selectFrom("consents").select("granted").where("document", "=", "sensitive_data").orderBy("recorded_at", "desc").limit(1).executeTakeFirst();
    return {
      decisions: await tx
        .selectFrom("enforcement_actions")
        .select(["id", "kind", "member_message", "ends_at", "created_at", "revoked_at"])
        .where("kind", "!=", "reinstatement")
        .orderBy("created_at", "desc")
        .execute(),
      appeals: await tx.selectFrom("appeals").select(["action_id", "status", "decided_at", "decision_note"]).execute(),
      membership: current,
      refund: current ? await coolingOffRefund(tx, current) : null,
      withdrawn: consent ? !consent.granted : false,
    };
  });

  const open = viewer.status === "active" || viewer.status === "restricted";
  let title: string = t("title");
  let body: ReactNode = t("body");
  let action: ReactNode = <ButtonLink href="/home" variant="outline">{t("home")}</ButtonLink>;
  if (viewer.status === "paused") {
    title = t("paused.title");
    body = t("paused.body");
    action = <ResumeButton />;
  } else if (viewer.status === "suspended") {
    title = viewer.suspendedUntil ? t("suspended.title", { date: whole(viewer.suspendedUntil) }) : t("suspended.titleOpen");
    body = t("suspended.body");
    action = null;
  } else if (viewer.status === "banned") {
    title = t("banned.title");
    body = t("banned.body");
    action = null;
  } else if (viewer.status === "restricted") {
    title = t("limited.title");
    const asked = !viewer.verified && verificationProvider() !== null && (await verificationState(viewer)) === "requested";
    if (asked) action = <ButtonLink href="/welcome/verify">{t("limited.check")}</ButtonLink>;
    body = asked ? t("limited.asked") : decisions.some((decision) => decision.kind === "restriction" && !decision.revoked_at) ? t("limited.decided") : t("limited.held");
  } else if (viewer.status === "deletion_scheduled") {
    title = t("deletion.title", { date: whole(viewer.deletionDueAt ?? new Date()) });
    body = withdrawn ? `${t("deletion.body")} ${t("consent")}` : t("deletion.body");
    action = <KeepAccountButton />;
  }
  const demo = demonstrationPassword(viewer);
  const renews = membership && membership.status !== "cancelling";

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="type-display">{title}</h1>
      <p className="type-lead mt-5 max-w-prose text-ink-soft">{body}</p>
      <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3">
        {action}
        <ButtonLink href={open ? "/support" : "/account/support"} variant={open ? "quiet" : "outline"}>{t("support")}</ButtonLink>
      </div>
      <div className="mt-14">
        {viewer.status === "active" && decisions.length === 0 ? <p className="border-t border-line pt-7 text-muted">{t("none")}</p> : null}
        {decisions.map((decision) => {
          const answer = appeals.find((row) => row.action_id === decision.id);
          return (
            <Part key={decision.id} title={t(`kinds.${decision.kind as "warning"}`)} className="not-first:mt-10">
              <p className="type-small -mt-4 text-muted">
                {t("decidedOn", { date: date(decision.created_at) })}
                {decision.ends_at ? ` · ${t("until", { date: date(decision.ends_at) })}` : null}
              </p>
              <p className="mt-4 max-w-prose whitespace-pre-line">{decision.member_message}</p>
              {answer?.status === "submitted" || answer?.status === "in_review" ? (
                <Notice className="mt-5">{t("appeal.sent")}</Notice>
              ) : answer?.status === "upheld" ? (
                <p className="mt-5 max-w-prose text-ink-soft">
                  {t("appeal.upheld", { date: date(answer.decided_at ?? decision.created_at) })} {answer.decision_note}
                </p>
              ) : answer?.status === "overturned" ? (
                <Notice tone="positive" className="mt-5" title={t("appeal.overturned")}>{answer.decision_note}</Notice>
              ) : decision.revoked_at ? (
                <p className="mt-5 text-ink-soft">{t("reversed", { date: date(decision.revoked_at) })}</p>
              ) : (
                <AppealForm decision={decision.id} />
              )}
            </Part>
          );
        })}
        {!open && renews ? (
          <Part title={b("title")} body={t("membership")}>
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <CancelButton back="/account/status" />
              {refund ? <RefundButton amount={formatMoney(refund.returned, refund.currency, locale)} back="/account/status" /> : null}
            </div>
          </Part>
        ) : null}
        {open ? null : <DownloadData demo={demo} />}
        {open || viewer.status === "deletion_scheduled" ? null : <DeleteAccount days={await graceDays()} paying={Boolean(renews)} demo={demo} />}
      </div>
    </div>
  );
}
