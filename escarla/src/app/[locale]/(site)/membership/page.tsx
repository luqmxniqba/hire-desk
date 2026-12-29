import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHead } from "@/components/site/page-head";
import { PriceTable } from "@/components/site/price-table";
import { ButtonLink } from "@/components/ui/button";
import { currencies } from "@/i18n/config";
import { publicMetadata } from "@/lib/seo";
import { plans, type Entitlements } from "@/lib/vocabulary";
import { currentSession } from "@/server/auth";
import { catalogue, yearlySaving } from "@/server/billing/catalogue";
import { paymentProvider } from "@/server/billing/provider";
import { isDemo } from "@/server/env";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("membership");
  return publicMetadata({ locale: await getLocale(), path: "/membership", title: t("title"), description: t("lead") });
}

export default async function MembershipPage() {
  const t = await getTranslations("membership");
  const planName = await getTranslations("vocabulary.plan");
  const [offers, session] = await Promise.all([catalogue(), currentSession()]);
  const of = (slug: (typeof plans)[number]) => offers.find((offer) => offer.slug === slug)?.entitlements;

  type Cell = (entitlements: Entitlements) => string | boolean;
  const flag =
    (key: keyof Entitlements): Cell =>
    (entitlements) =>
      Boolean(entitlements[key]);
  const rows: [Parameters<typeof t>[0], Cell][] = [
    ["compare.rows.introductions", (e) => (e.daily_introductions === null ? t("compare.unlimited") : String(e.daily_introductions))],
    ["compare.rows.likes", (e) => (e.daily_likes >= 100 ? t("compare.fairUse") : String(e.daily_likes))],
    ["compare.rows.photos", (e) => String(e.photo_limit)],
    ["compare.rows.prompts", (e) => String(e.prompt_limit)],
    ["compare.rows.messages", () => true],
    ["compare.rows.safety", () => true],
    ["compare.rows.seeLikes", flag("see_incoming_likes")],
    ["compare.rows.filters", flag("advanced_filters")],
    ["compare.rows.notes", flag("like_notes")],
    ["compare.rows.translation", flag("translation")],
    ["compare.rows.expiry", flag("message_expiry")],
    ["compare.rows.tones", flag("profile_tones")],
    ["compare.rows.incognito", flag("incognito")],
    ["compare.rows.privateNotes", flag("private_notes")],
    ["compare.rows.places", flag("places")],
    ["compare.rows.support", (e) => (e.priority_support ? t("compare.priority") : t("compare.standardSupport"))],
  ];

  return (
    <>
      <PageHead title={t("title")} lead={t("lead")} />
      <section data-tone="ink" className="bg-canvas">
        <div className="page-width page-gutter py-16 lg:py-24">
          <PriceTable
            detailed
            offers={offers.map(({ slug, entitlements, prices }) => ({ slug, entitlements, prices }))}
            currencies={[...currencies]}
            saving={Object.fromEntries(currencies.map((c) => [c, Math.max(0, ...offers.map((offer) => yearlySaving(offer, c)))]))}
            signedIn={session !== null}
            onSale={paymentProvider() !== null}
          />
          <p className="type-small mt-12 max-w-[52rem] border-t border-line pt-8 text-muted">{t("terms")}</p>
          {isDemo() ? <p className="type-small mt-3 text-ornament-text">{t("simulated")}</p> : null}
        </div>
      </section>

      <section className="page-width page-gutter section-space">
        <div className="max-w-[46rem]">
          <h2 className="type-heading">{t("everyone.title")}</h2>
          <p className="type-lead mt-5 text-ink-soft">{t("everyone.body")}</p>
        </div>

        <h2 className="type-heading mt-28">{t("compare.title")}</h2>
        {/* On a phone each feature sits above its three answers, so nothing scrolls sideways. The roles
            keep it a table for screen readers once the rows are laid out as grids. */}
        <table role="table" className="mt-8 block w-full border-collapse text-start sm:table">
          <thead role="rowgroup" className="sticky top-0 z-10 block bg-canvas sm:static sm:table-header-group">
            <tr role="row" className="grid grid-cols-3 border-b border-line-strong sm:table-row">
              <th role="columnheader" scope="col" className="w-[34%] py-4 text-start font-normal text-muted max-sm:sr-only">
                {t("compare.feature")}
              </th>
              {plans.map((plan) => (
                <th role="columnheader" key={plan} scope="col" className="type-title py-4 pe-4 text-start">
                  {planName(plan)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block sm:table-row-group">
            {rows.map(([label, cell]) => (
              <tr role="row" key={label} className="grid grid-cols-3 border-b border-line py-3.5 sm:table-row">
                <th role="rowheader" scope="row" className="text-start font-normal max-sm:col-span-3 max-sm:pb-1 max-sm:text-muted sm:py-4 sm:pe-4">
                  {t(label)}
                </th>
                {plans.map((plan) => {
                  const entitlements = of(plan);
                  const value = entitlements ? cell(entitlements) : false;
                  return (
                    <td role="cell" key={plan} className="figures-tabular pe-4 align-top text-[0.9375rem] sm:py-4">
                      {typeof value === "string" ? value : <Tick included={value} label={value ? t("compare.included") : t("compare.notIncluded")} />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <div id="billing" className="mt-28 grid gap-x-8 gap-y-10 lg:grid-cols-12">
          <h2 className="type-heading lg:col-span-4">{t("billing.title")}</h2>
          <dl className="border-t border-line lg:col-span-8">
            {(["renewal", "reminders", "cancel", "coolingOff", "refunds"] as const).map((item) => (
              <div key={item} className="grid gap-1.5 border-b border-line py-6 sm:grid-cols-[13rem_1fr] sm:gap-8">
                <dt className="type-title">{t(`billing.items.${item}.title`)}</dt>
                <dd className="text-ink-soft">{t(`billing.items.${item}.body`)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="mt-28 grid gap-x-8 gap-y-10 lg:grid-cols-12">
          <h2 className="type-heading lg:col-span-4">{t("faq.title")}</h2>
          <div className="border-t border-line lg:col-span-8">
            {(["free", "limits", "money"] as const).map((item) => (
              <details key={item} className="disclosure border-b border-line">
                <summary className="type-title flex items-start justify-between gap-8 py-6">{t(`faq.items.${item}.q`)}</summary>
                <p className="max-w-[40rem] pb-7 text-ink-soft">{t(`faq.items.${item}.a`, { likes: of("premium")?.daily_likes ?? 100 })}</p>
              </details>
            ))}
            {session ? null : (
              <ButtonLink href="/join" size="lg" className="mt-14">
                {t("cta")}
              </ButtonLink>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function Tick({ included, label }: { included: boolean; label: string }) {
  return (
    <span className="inline-flex">
      <svg aria-hidden viewBox="0 0 16 16" className="mt-1 size-4 fill-none">
        {included ? (
          <path d="m2.5 8.5 3.6 3.6L13.5 4" className="stroke-ink" strokeWidth="1.4" />
        ) : (
          <path d="M5 8h6" className="stroke-line-strong" strokeWidth="1.2" />
        )}
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
