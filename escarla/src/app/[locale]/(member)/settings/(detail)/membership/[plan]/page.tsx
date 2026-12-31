import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app/page-header";
import { Coming } from "@/components/ui/coming";
import { Notice } from "@/components/ui/notice";
import { OrderForm, PromotionCode } from "@/features/billing/order-form";
import type { Currency } from "@/i18n/config";
import { Link, redirect } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { privateMetadata } from "@/lib/seo";
import { catalogue, yearlySaving } from "@/server/billing/catalogue";
import { paymentProvider } from "@/server/billing/provider";
import type { Quote } from "@/server/billing/quote";
import { getQuote } from "@/server/billing/service";
import { DomainError } from "@/server/errors";
import { requireViewer } from "@/server/viewer";

type Props = PageProps<"/[locale]/settings/membership/[plan]">;
const isPaid = (plan: string): plan is "premium" | "elite" => plan === "premium" || plan === "elite";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { plan } = await params;
  const n = await getTranslations("vocabulary.plan");
  return { ...privateMetadata, title: isPaid(plan) ? n(plan) : undefined };
}

export default async function OrderPage({ params, searchParams }: Props) {
  const viewer = await requireViewer();
  const { plan } = await params;
  if (!isPaid(plan)) notFound();
  const query = await searchParams;
  const locale = await getLocale();
  const t = await getTranslations("billing.order");
  const m = await getTranslations("membership");
  const n = await getTranslations("vocabulary.plan");
  const e = await getTranslations("errors");
  const provider = paymentProvider();
  const offer = (await catalogue()).find(({ slug }) => slug === plan);
  if (!offer) notFound();

  const interval = query.interval === "year" ? "year" : "month";
  const code = typeof query.code === "string" ? query.code.slice(0, 20) : "";
  const buyer = { userId: viewer.userId, currency: viewer.currency, locale };
  let quote: Quote;
  let codeProblem = false;
  try {
    quote = await getQuote(buyer, { plan, interval, code: code || undefined });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    if (error.key === "already_subscribed") return redirect({ href: "/settings/membership", locale });
    if (error.key !== "promotion_invalid") throw error;
    codeProblem = true;
    quote = await getQuote(buyer, { plan, interval });
  }

  const saving = yearlySaving(offer, quote.currency as Currency);
  const features = Object.keys(await import("@messages/en/membership.json").then((file) => file.plans[plan].features));
  return (
    <>
      <PageHeader title={n(plan)} back="/settings/membership">
        <p>{t(`lead.${plan}`)}</p>
      </PageHeader>
      <h2 className="type-title">{t("includes")}</h2>
      <ul className="mt-4 mb-10 grid gap-3 sm:grid-cols-2 sm:gap-x-10">
        {features.map((feature) => (
          <li key={feature} className="flex gap-3">
            <span aria-hidden className="mt-[0.78em] h-px w-3.5 shrink-0 bg-ornament" />
            {m(`plans.${plan}.features.${feature}` as "plans.elite.features.everything", {
              photos: offer.entitlements.photo_limit, likes: offer.entitlements.daily_likes, introductions: offer.entitlements.daily_introductions ?? 0,
            })}
          </li>
        ))}
      </ul>
      {provider ? (
        <>
          <nav aria-label={m("interval.legend")} className="mb-8 inline-grid grid-cols-2 border border-line-strong">
            {(["month", "year"] as const).map((option) => (
              <Link
                key={option}
                href={{ pathname: `/settings/membership/${plan}`, query: { ...(option === "year" ? { interval: "year" } : {}), ...(code && !codeProblem ? { code } : {}) } }}
                replace
                scroll={false}
                aria-current={option === interval ? "true" : undefined}
                className={cn("relative px-5 py-3 text-center text-[0.9375rem] transition-colors", option === interval && "bg-accent text-on-accent")}
              >
                {m(`interval.${option}`)}
                {option === "year" && saving > 0 ? <span className="ms-2 opacity-75">{m("interval.saving", { percent: saving })}</span> : null}
                <Coming className="inset-0 bg-accent/15" />
              </Link>
            ))}
          </nav>
          {quote.kind === "new" ? (
            <div className="mb-10">
              <PromotionCode
                key={`${code}${interval}`}
                plan={plan}
                interval={interval}
                code={code}
                applied={quote.promotion ? { percent: quote.promotion.percentOff, periods: quote.promotion.periods } : null}
                problem={codeProblem ? e("promotion_invalid") : null}
              />
            </div>
          ) : null}
          <OrderForm
            key={`${interval}${quote.promotion?.code ?? ""}`}
            simulated={provider.simulated ? m("simulated") : null}
            order={{
              id: crypto.randomUUID(),
              kind: quote.kind, plan, replaces: quote.replaces, interval, currency: quote.currency,
              price: quote.price, first: quote.first, renewal: quote.renewal, credit: quote.credit,
              promotion: quote.promotion ? { code: quote.promotion.code, percentOff: quote.promotion.percentOff, periods: quote.promotion.periods } : null,
              startsAt: quote.startsAt.toISOString(), renewsAt: quote.renewsAt.toISOString(), waitsUntil: quote.waitsUntil.toISOString(),
              coolingOffDays: quote.coolingOffDays, coolingOffUntil: quote.coolingOffUntil.toISOString(),
            }}
          />
        </>
      ) : (
        <Notice>{t("unavailable")}</Notice>
      )}
    </>
  );
}
