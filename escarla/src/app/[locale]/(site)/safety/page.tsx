import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { QuickExit } from "@/components/quick-exit";
import { PageHead } from "@/components/site/page-head";
import { ButtonLink } from "@/components/ui/button";
import { homeRegion, regions } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { helplines, type HelplineRegion } from "@/lib/helplines";
import { publicMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("safety");
  return publicMetadata({ locale: await getLocale(), path: "/safety", title: t("title"), description: t("description") });
}

const sections = ["report", "verified", "meeting", "money", "images", "helplines"] as const;

export default function SafetyPage() {
  const t = useTranslations("safety");
  const emergency = regions[homeRegion].emergencyNumber;
  return (
    <>
      <PageHead title={t("title")} lead={t("lead")} />

      <section aria-labelledby="emergency" data-tone="wine" className="bg-canvas">
        <div className="page-width page-gutter flex flex-wrap items-center justify-between gap-x-12 gap-y-6 py-9">
          <div className="max-w-2xl">
            <h2 id="emergency" className="type-heading">
              {t("emergency.title")}
            </h2>
            <p className="mt-2 text-ink-soft">{t("emergency.body", { number: emergency })}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href={`tel:${emergency}`}
              className="inline-flex h-12 items-center rounded-sm bg-accent px-6 text-[0.9375rem] font-medium text-on-accent hover:bg-accent-hover"
            >
              {t("emergency.call", { number: emergency })}
            </a>
            <QuickExit>{t("emergency.leave")}</QuickExit>
          </div>
        </div>
      </section>

      <div className="page-width page-gutter grid gap-x-8 pt-16 pb-32 lg:grid-cols-12 lg:pt-24">
        <nav aria-label={t("contents")} className="mb-20 lg:col-span-3 lg:mb-0">
          <ul className="grid border-t border-line lg:sticky lg:top-32">
            {sections.map((section) => (
              <li key={section} className="border-b border-line">
                <a href={`#${section}`} className="block py-3 underline-offset-4 hover:underline">
                  {t(`sections.${section}`)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="grid min-w-0 gap-28 lg:col-span-8 lg:col-start-5">
          <Section id="report" title={t("report.title")} body={t("report.body")}>
            <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
              <div className="grid content-start gap-4 border-t border-line-strong pt-5">
                <h3 className="type-title">{t("report.member")}</h3>
                <ButtonLink href="/home" className="justify-self-start">
                  {t("report.memberAction")}
                </ButtonLink>
              </div>
              <div className="grid content-start gap-4 border-t border-line-strong pt-5">
                <h3 className="type-title">{t("report.visitor")}</h3>
                <ButtonLink href="/contact?topic=report" variant="outline" className="justify-self-start">
                  {t("report.visitorAction")}
                </ButtonLink>
              </div>
            </div>
            <h3 className="type-title mt-16">{t("report.steps.title")}</h3>
            <ol className="mt-5 border-t border-line">
              {(["receive", "review", "decide"] as const).map((step, index) => (
                <li key={step} className="grid grid-cols-[2.5rem_1fr] border-b border-line py-6">
                  <span aria-hidden className="font-display text-[1.75rem] leading-none font-light text-ornament-text">
                    {index + 1}
                  </span>
                  <div>
                    <h4 className="font-medium">{t(`report.steps.${step}.title`)}</h4>
                    <p className="mt-1 max-w-prose text-ink-soft">{t(`report.steps.${step}.body`)}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Link href="/legal/reporting" className="mt-6 inline-block py-2 underline decoration-ornament underline-offset-[0.35em]">
              {t("report.procedures")}
            </Link>
          </Section>

          <Section id="verified" title={t("verified.title")} body={t("verified.body")}>
            <div className="mt-10 grid gap-x-10 gap-y-10 sm:grid-cols-2">
              <div>
                <h3 className="font-medium">{t("verified.does.title")}</h3>
                <ul className="mt-3 border-t border-line">
                  {(["document", "face", "age"] as const).map((item) => (
                    <li key={item} className="border-b border-line py-3.5 text-ink-soft">
                      {t(`verified.does.items.${item}`)}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="font-medium">{t("verified.doesnt.title")}</h3>
                <ul className="mt-3 border-t border-line">
                  {(["kind", "single", "record", "truth"] as const).map((item) => (
                    <li key={item} className="border-b border-line py-3.5 text-ink-soft">
                      {t(`verified.doesnt.items.${item}`)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Section>

          <Section id="meeting" title={t("meeting.title")} body={t("meeting.body")}>
            <dl className="mt-10 border-t border-line">
              {(["video", "public", "tell", "travel", "drink", "angela", "leave"] as const).map((item) => (
                <div key={item} className="grid gap-1.5 border-b border-line py-6 sm:grid-cols-[15rem_1fr] sm:gap-8">
                  <dt className="type-title">{t(`meeting.items.${item}.title`)}</dt>
                  <dd className="text-ink-soft">{t(`meeting.items.${item}.body`)}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section id="money" title={t("money.title")} body={t("money.body")}>
            <ul className="mt-10 grid gap-x-10 border-t border-line sm:grid-cols-2">
              {(["fast", "app", "video", "crisis", "invest", "parcel"] as const).map((sign) => (
                <li key={sign} className="border-b border-line py-4">
                  {t(`money.signs.${sign}`)}
                </li>
              ))}
            </ul>
            <p className="mt-8 max-w-[42rem] text-ink-soft">{t("money.arrangements")}</p>
            <div className="mt-10 border-s-2 border-accent ps-6">
              <h3 className="type-title">{t("money.already.title")}</h3>
              <p className="mt-2 max-w-[40rem] text-ink-soft">{t("money.already.body")}</p>
            </div>
            <Link href="/help/spotting-scams" className="mt-6 inline-block py-2 underline decoration-ornament underline-offset-[0.35em]">
              {t("money.action")}
            </Link>
          </Section>

          <Section id="images" title={t("images.title")} body={t("images.body")}>
            <ol className="mt-10 border-t border-line">
              {(["stop", "keep", "tell", "down", "hash"] as const).map((step) => (
                <li key={step} className="border-b border-line py-4">
                  {t(`images.steps.${step}`)}
                </li>
              ))}
            </ol>
            <Link href="/contact?topic=intimate" className="mt-6 inline-block py-2 underline decoration-ornament underline-offset-[0.35em]">
              {t("images.action")}
            </Link>
          </Section>

          <Section id="helplines" title={t("helplines.title")} body={t("helplines.body")}>
            {(Object.keys(helplines) as HelplineRegion[]).map((region) => (
              <div key={region} className="mt-12">
                <h3 className="type-title">{t(`helplines.region.${region}`)}</h3>
                <ul className="mt-3 border-t border-line">
                  {helplines[region].map((line) => (
                    <li key={line.key} className="grid gap-x-8 gap-y-1 border-b border-line py-4 sm:grid-cols-[1fr_auto]">
                      <div>
                        <p className="font-medium">{line.name}</p>
                        <p className="type-small text-muted">
                          {t(`helplines.items.${line.key}`)}
                          {"always" in line && line.always ? `. ${t("helplines.always")}` : null}
                        </p>
                      </div>
                      <div className="flex items-center gap-6">
                        {"phone" in line ? (
                          <a href={`tel:${line.phone.replace(/\s/g, "")}`} className="figures-tabular inline-flex min-h-11 items-center underline decoration-ornament underline-offset-4">
                            {line.phone}
                          </a>
                        ) : null}
                        {"url" in line ? (
                          <a
                            href={line.url}
                            rel="noopener noreferrer"
                            aria-label={`${t("helplines.website")}: ${line.name}`}
                            className="type-small inline-flex min-h-11 items-center text-muted underline underline-offset-4 hover:text-ink"
                          >
                            {t("helplines.website")}
                          </a>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Section>

          <section className="border-t border-line-strong pt-10">
            <h2 className="type-heading">{t("guidelines.title")}</h2>
            <p className="type-lead mt-4 max-w-[36rem] text-ink-soft">{t("guidelines.body")}</p>
            <ButtonLink href="/legal/community" variant="outline" className="mt-7">
              {t("guidelines.action")}
            </ButtonLink>
          </section>
        </div>
      </div>
    </>
  );
}

function Section({ id, title, body, children }: { id: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-28">
      <h2 id={`${id}-title`} className="type-heading text-[clamp(2rem,1.5rem+1.6vw,2.9rem)]">
        {title}
      </h2>
      <p className="type-lead mt-5 max-w-[42rem] text-ink-soft">{body}</p>
      {children}
    </section>
  );
}
