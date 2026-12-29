import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { AskForRefund, KeepButton } from "@/features/billing/manage";
import { Part, rows } from "@/features/settings/part";
import type { Currency } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/money";
import { privateMetadata } from "@/lib/seo";
import type { Plan } from "@/lib/vocabulary";
import { catalogue } from "@/server/billing/catalogue";
import { readMembership } from "@/server/billing/membership";
import { paymentProvider } from "@/server/billing/provider";
import { coolingOffRefund } from "@/server/billing/service";
import { asMember } from "@/server/db";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings.sections.membership");
  return { ...privateMetadata, title: t("title") };
}

export default async function MembershipPage() {
  const viewer = await requireViewer();
  const locale = await getLocale();
  const t = await getTranslations("billing");
  const s = await getTranslations("settings.sections.membership");
  const m = await getTranslations("membership");
  const n = await getTranslations("vocabulary.plan");
  const format = regionalFormat(locale);
  const date = (at: Date | string) => format.dateTime(new Date(at), "day");
  const provider = paymentProvider();
  const offers = (await catalogue()).filter((offer) => offer.slug !== "standard");

  const { membership, refund, payments, requests } = await asMember(viewer.userId, async (tx) => {
    const current = await readMembership(tx, viewer.userId);
    return {
      membership: current,
      refund: current ? await coolingOffRefund(tx, current) : null,
      payments: await tx
        .selectFrom("payments")
        .select(["id", "invoice_number", "plan_slug", "billing_interval", "currency", "amount_minor", "refunded_minor", "status", "period_start", "period_end", "created_at"])
        .orderBy("created_at", "desc")
        .limit(60)
        .execute(),
      requests: await tx
        .selectFrom("refund_requests")
        .select(["payment_id", "status", "due_at", "decided_at", "decision_note"])
        .where("status", "in", ["submitted", "approved", "declined"])
        .orderBy("created_at")
        .execute(),
    };
  });
  const currency = (membership?.currency ?? viewer.currency) as Currency;
  const money = (minor: number) => formatMoney(minor, currency, locale);
  const waiting = membership?.pending ?? false;

  return (
    <>
      <PageHeader title={s("title")} back="/settings" />

      <section className="border-t border-line pt-7">
        {membership ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <h2 className="type-display font-light">{n(membership.plan)}</h2>
              <p className="text-muted">{t("now.price", { amount: money(membership.amount), interval: membership.interval })}</p>
            </div>
            <div className="mt-4 grid max-w-prose gap-2 text-ink-soft">
              {membership.status === "past_due" ? (
                <Notice tone="caution" title={t("now.pastDue")} className="mb-2">{t("now.pastDueBody")}</Notice>
              ) : waiting ? (
                <p>{t("now.waiting", { date: date(membership.periodStart), amount: money(membership.nextAmount) })}</p>
              ) : membership.status === "cancelling" ? (
                <p>{t("now.ends", { plan: n(membership.plan), date: date(membership.periodEnd) })}</p>
              ) : membership.next ? (
                <p>{t("now.changes", { plan: n(membership.next.plan), date: date(membership.periodEnd), amount: money(membership.next.amount), interval: membership.next.interval })}</p>
              ) : (
                <p>{t("now.renews", { date: date(membership.periodEnd), amount: money(membership.nextAmount) })}</p>
              )}
              {membership.fullPriceFrom && !membership.next && membership.status !== "cancelling" ? (
                <p>{t("now.full", { date: date(membership.fullPriceFrom), amount: money(membership.amount), interval: membership.interval })}</p>
              ) : null}
              {refund ? <p>{t("now.mind", { date: date(refund.until), amount: money(refund.returned) })}</p> : null}
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-3">
              {membership.status === "cancelling" ? (
                <KeepButton>{t("action.keep")}</KeepButton>
              ) : membership.next ? (
                <KeepButton variant="outline">{t("action.stay", { plan: n(membership.plan) })}</KeepButton>
              ) : null}
              {membership.status !== "cancelling" ? (
                <ButtonLink href="/settings/membership/cancel" variant="outline">{t("action.cancel")}</ButtonLink>
              ) : refund ? (
                <ButtonLink href="/settings/membership/cancel" variant="outline">{t("action.refund")}</ButtonLink>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <h2 className="type-display font-light">{n("standard")}</h2>
            <p className="mt-4 max-w-prose text-ink-soft">{t("now.free")} {t("now.freeBody")}</p>
          </>
        )}
      </section>

      <Part
        title={membership ? t("action.change") : t("choices")}
        aside={<Link href="/membership" className="type-small whitespace-nowrap underline decoration-ink/30 underline-offset-4 hover:decoration-ink">{t("action.compare")}</Link>}
        body={provider ? undefined : t("choicesNone")}
      >
        <ul className={rows}>
          {offers.map((offer) => {
            const month = offer.prices[currency]?.month;
            const year = offer.prices[currency]?.year;
            if (!month || !year) return null;
            const slug = offer.slug as Exclude<Plan, "standard">;
            return (
              <li key={slug} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-6">
                <div>
                  <h3 className="type-title">{n(slug)}</h3>
                  <p className="mt-0.5 text-ink-soft">{t(`order.lead.${slug}`)}</p>
                  <p className="type-small figures-tabular mt-1 text-muted">{t("from", { amount: money(month.amount), yearly: money(year.amount) })}</p>
                </div>
                {provider ? (
                  <ButtonLink
                    href={{ pathname: `/settings/membership/${slug}`, query: membership?.plan === slug && membership.interval === "month" ? { interval: "year" } : {} }}
                    variant="outline"
                    size="sm"
                  >
                    {membership?.plan === slug ? m(`interval.${membership.interval === "month" ? "year" : "month"}`) : m("choose", { plan: n(slug) })}
                  </ButtonLink>
                ) : null}
              </li>
            );
          })}
        </ul>
        {provider?.simulated ? <p className="type-small mt-5 max-w-prose text-muted">{m("simulated")}</p> : null}
      </Part>

      <Part id="payments" title={t("payments.title")}>
        {payments.length === 0 ? (
          <p className="text-muted">{t("payments.none")}</p>
        ) : (
          <ul className={rows}>
            {payments.map((payment) => {
              const own = (minor: number) => formatMoney(minor, payment.currency.trim(), locale);
              const request = requests.findLast((row) => row.payment_id === payment.id);
              const open = request?.status === "submitted" || request?.status === "approved";
              const left = payment.amount_minor - payment.refunded_minor;
              return (
                <li key={payment.id} className="grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div>
                    <p className="font-medium">
                      {t("payments.item", { plan: n(payment.plan_slug as Plan), interval: payment.billing_interval })}
                    </p>
                    <p className="type-small figures-tabular text-muted">
                      {t("payments.period", {
                        from: format.dateTime(new Date(payment.period_start), "short"),
                        to: format.dateTime(new Date(payment.period_end), "short"),
                      })}
                      {" · "}
                      {t("payments.invoice", { number: payment.invoice_number })}
                    </p>
                    {open ? (
                      <p className="type-small mt-1.5 text-ink-soft">{t("payments.asked", { date: date(request.due_at) })}</p>
                    ) : request?.status === "declined" && request.decided_at ? (
                      <p className="type-small mt-1.5 max-w-prose text-ink-soft">
                        {t("payments.declined", { date: date(request.decided_at), note: request.decision_note ?? "" })}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-baseline justify-between gap-6 sm:grid sm:content-start sm:justify-items-end sm:gap-1">
                    <p className="figures-tabular">
                      {own(payment.amount_minor)}{" "}
                      <span className="type-small text-muted">{t(`payments.status.${payment.status}`, { amount: own(payment.refunded_minor) })}</span>
                    </p>
                    {!open && left > 0 && payment.status !== "failed" ? (
                      <AskForRefund payment={payment.id} amount={own(left)} date={date(payment.created_at)} />
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Part>
    </>
  );
}
