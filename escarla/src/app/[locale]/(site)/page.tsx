import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Photograph, veilOf } from "@/components/site/photograph";
import { PriceTable } from "@/components/site/price-table";
import { VeilDemo } from "@/components/site/veil-demo";
import { ButtonLink } from "@/components/ui/button";
import { homeRegion, regions } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { publicMetadata } from "@/lib/seo";
import { currentSession } from "@/server/auth";
import { catalogue, yearlySaving } from "@/server/billing/catalogue";
import { paymentProvider } from "@/server/billing/provider";
import { isDemo } from "@/server/env";

export async function generateMetadata(): Promise<Metadata> {
  return publicMetadata({ locale: await getLocale(), path: "/" });
}

export default async function HomePage() {
  const t = await getTranslations("home");
  const membership = await getTranslations("membership");
  const [offers, session] = await Promise.all([catalogue(), currentSession()]);
  const { currency } = regions[homeRegion];

  return (
    <>
      <section data-tone="ink" className="site-hero relative isolate overflow-hidden bg-obsidian">
        {/* On a short window the picture and the space above the words give way, so that the button stays in view. */}
        <div className="site-hero-image absolute inset-x-0 top-0 -z-10 h-[clamp(18rem,140svh-37.75rem,68svh)] lg:start-[30%] lg:h-full xl:start-[24%]">
          <Photograph
            name="street"
            alt={t("hero.imageAlt")}
            fill
            priority
            sizes="(min-width: 1024px) 76vw, 100vw"
            className="object-cover object-[46%_42%]"
          />
        </div>
        <div className="page-width page-gutter flex min-h-[calc(100svh-1rem)] flex-col justify-end pt-[clamp(11rem,95svh-27rem,44svh)] pb-8 lg:min-h-[min(100svh-var(--banner),64rem)] lg:pt-[clamp(6.5rem,29svh-5.25rem,11rem)] lg:pb-10">
          <h1 className="type-hero max-w-[11ch]">{t("hero.title")}</h1>
          <p className="type-lead mt-6 max-w-[36rem] text-pretty text-ink-soft lg:mt-8">{t("hero.body")}</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-3 lg:mt-10">
            <ButtonLink href="/join" size="lg">
              {t("hero.join")}
            </ButtonLink>
            <ButtonLink href="/sign-in" variant="quiet" size="lg">
              {t("hero.signIn")}
            </ButtonLink>
          </div>
          <ul className="type-small mt-12 flex flex-wrap gap-x-10 gap-y-2 border-t border-line pt-5 text-ink-soft lg:mt-20">
            {(["adults", "checked", "adverts"] as const).map((fact) => (
              <li key={fact}>{t(`hero.facts.${fact}`)}</li>
            ))}
          </ul>
        </div>
      </section>

      <section id="experience" className="page-width page-gutter section-space">
        <div className="grid gap-x-8 gap-y-8 lg:grid-cols-12 lg:items-end">
          <h2 className="type-display lg:col-span-6">{t("experience.title")}</h2>
          <p className="type-lead max-w-[36rem] text-ink-soft lg:col-span-5 lg:col-start-8">{t("experience.lead")}</p>
        </div>
        <div className="mt-14 grid gap-x-8 gap-y-14 lg:mt-24 lg:grid-cols-12">
          <figure className="reveal -mx-5 sm:mx-0 lg:col-span-8">
            <Photograph name="gallery" alt={t("experience.imageTwoAlt")} sizes="(min-width: 1024px) 60vw, 100vw" className="w-full" />
          </figure>
          <Point title={t("experience.items.selection.title")} className="lg:col-span-4 lg:self-end">
            {t("experience.items.selection.body")}
          </Point>
          <figure className="reveal ms-auto w-[78%] sm:w-[60%] lg:col-span-4 lg:col-start-5 lg:row-start-2 lg:-mt-28 lg:w-full">
            <Photograph name="bar" alt={t("experience.imageOneAlt")} sizes="(min-width: 1024px) 30vw, 78vw" className="w-full" />
          </figure>
          <Point title={t("experience.items.profiles.title")} className="lg:col-span-3 lg:col-start-1 lg:row-start-2 lg:self-center">
            {t("experience.items.profiles.body")}
          </Point>
          <Point title={t("experience.items.mutual.title")} className="lg:col-span-3 lg:col-start-10 lg:row-start-2 lg:self-end">
            {t("experience.items.mutual.body")}
          </Point>
        </div>
      </section>

      <section data-tone="wine" className="bg-canvas">
        <div className="page-width page-gutter section-space grid gap-x-8 gap-y-16 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6 lg:col-start-7 lg:row-start-1">
            <h2 className="type-display max-w-[12ch]">{t("veil.title")}</h2>
            <p className="type-lead mt-7 max-w-[34rem] text-ink-soft">{t("veil.body")}</p>
            <dl className="mt-12 max-w-[36rem] border-t border-line">
              {(["incognito", "places", "discreet"] as const).map((point) => (
                <div key={point} className="grid gap-1 border-b border-line py-5 sm:grid-cols-[11rem_1fr] sm:gap-6">
                  <dt className="font-medium">{t(`veil.points.${point}.title`)}</dt>
                  <dd className="text-ink-soft">{t(`veil.points.${point}.body`)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="w-full max-w-[27rem] lg:col-span-5 lg:row-start-1">
            <VeilDemo
              veil={veilOf("portrait")}
              photograph={
                <Photograph name="portrait" alt={t("veil.photoAlt")} fill sizes="(min-width: 1024px) 27rem, 90vw" className="object-cover object-top" />
              }
            />
          </div>
        </div>
      </section>

      <section className="page-width page-gutter section-space grid gap-x-8 gap-y-14 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-32">
            <h2 className="type-heading max-w-[16ch] text-[clamp(2rem,1.5rem+1.9vw,3.1rem)]">{t("assurance.title")}</h2>
            <p className="type-lead mt-6 max-w-[32rem] text-ink-soft">{t("assurance.body")}</p>
            <ButtonLink href="/safety" variant="outline" className="mt-9">
              {t("assurance.action")}
            </ButtonLink>
          </div>
        </div>
        <div className="lg:col-span-6 lg:col-start-7">
          <dl className="border-t border-line">
            {(["identity", "people", "scams", "money", "data"] as const).map((item) => (
              <div key={item} className="grid gap-2 border-b border-line py-7 sm:grid-cols-[13rem_1fr] sm:gap-8">
                <dt className="type-title">{t(`assurance.items.${item}.title`)}</dt>
                <dd className="text-ink-soft">{t(`assurance.items.${item}.body`)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-12 max-w-[40rem] font-display text-[clamp(1.35rem,1.2rem+0.7vw,1.75rem)] leading-[1.35] font-light italic">
            {t("assurance.honest")}
          </p>
        </div>
      </section>

      <section className="bg-sunk">
        <div className="page-width page-gutter section-space">
          <h2 className="type-display">{t("steps.title")}</h2>
          <ol className="mt-14 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
            {(["profile", "verify", "meet", "connect"] as const).map((step, index) => (
              <li key={step} className="border-t border-line-strong pt-6">
                <span aria-hidden className="font-display text-[2.75rem] leading-none font-light text-ornament-text">
                  {index + 1}
                </span>
                <h3 className="type-title mt-6">{t(`steps.items.${step}.title`)}</h3>
                <p className="mt-2.5 max-w-[30ch] text-ink-soft">{t(`steps.items.${step}.body`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="membership" data-tone="ink" className="bg-canvas">
        <div className="page-width page-gutter section-space">
          <div className="grid gap-x-8 gap-y-6 lg:grid-cols-12 lg:items-end">
            <h2 className="type-display lg:col-span-6">{t("pricing.title")}</h2>
            <p className="type-lead max-w-[34rem] text-ink-soft lg:col-span-5 lg:col-start-8">{t("pricing.body")}</p>
          </div>
          <div className="mt-14 lg:mt-20">
            <PriceTable
              offers={offers.map(({ slug, entitlements, prices }) => ({ slug, entitlements, prices }))}
              currencies={[currency]}
              saving={{ [currency]: Math.max(0, ...offers.map((offer) => yearlySaving(offer, currency))) }}
              signedIn={session !== null}
              onSale={paymentProvider() !== null}
            />
          </div>
          <div className="mt-14 grid gap-x-8 gap-y-5 border-t border-line pt-8 lg:grid-cols-12">
            <div className="type-small grid gap-3 text-muted lg:col-span-8">
              <p>{membership("terms")}</p>
              {isDemo() ? <p className="text-ornament-text">{membership("simulated")}</p> : null}
            </div>
            <div className="lg:col-span-4 lg:text-end">
              <ButtonLink href="/membership" variant="quiet">
                {t("pricing.action")}
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>

      <section id="questions" className="page-width page-gutter section-space grid gap-x-8 gap-y-10 lg:grid-cols-12">
        <h2 className="type-display max-w-[9ch] lg:col-span-5">{t("faq.title")}</h2>
        <div className="lg:col-span-7">
          <div className="border-t border-line">
            {(["who", "sugar", "check", "seen", "ai", "cancel", "where"] as const).map((item) => (
              <details key={item} name="questions" className="disclosure border-b border-line">
                <summary className="flex items-start justify-between gap-8 py-6">
                  <span className="type-title">{t(`faq.items.${item}.q`)}</span>
                </summary>
                <p className="max-w-[40rem] pb-8 text-ink-soft">{t(`faq.items.${item}.a`)}</p>
              </details>
            ))}
          </div>
          <Link href="/help" className="mt-8 inline-block py-2 underline decoration-ornament underline-offset-[0.35em]">
            {t("faq.more")}
          </Link>
        </div>
      </section>

      <section data-tone="ink" className="relative isolate overflow-hidden bg-obsidian">
        <div className="site-closing-image absolute inset-x-0 top-0 -z-10">
          <Photograph name="window-table" alt={t("closing.imageAlt")} fill sizes="100vw" className="object-cover object-[67%_36%]" />
        </div>
        <div className="page-width page-gutter flex flex-col justify-end pt-[50svh] pb-16 lg:min-h-[48rem] lg:justify-center lg:py-32">
          <h2 className="type-display max-w-[13ch]">{t("closing.title")}</h2>
          <div className="mt-10">
            <ButtonLink href="/join" size="lg">
              {t("closing.action")}
            </ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}

function Point({ title, className, children }: { title: string; className?: string; children: string }) {
  return (
    <div className={className}>
      <h3 className="type-heading">{title}</h3>
      <p className="mt-4 max-w-[34ch] text-ink-soft">{children}</p>
    </div>
  );
}
