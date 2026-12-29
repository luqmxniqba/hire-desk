import { useTranslations } from "next-intl";
import { Monogram } from "@/components/brand/monogram";
import { Wordmark } from "@/components/brand/wordmark";
import { LanguageSwitcher } from "@/components/language-switcher";
import { homeRegion, regions } from "@/i18n/config";
import { Link } from "@/i18n/navigation";

const groups = {
  escarla: { experience: "/#experience", membership: "/membership", questions: "/#questions", join: "/join" },
  safety: {
    safety: "/safety",
    report: "/safety#report",
    guidelines: "/legal/community",
    meeting: "/safety#meeting",
    helplines: "/safety#helplines",
  },
  help: { help: "/help", contact: "/contact", cancel: "/help/cancel-membership" },
  legal: {
    terms: "/legal/terms",
    privacy: "/legal/privacy",
    cookies: "/legal/cookies",
    subscriptions: "/legal/subscriptions",
    reporting: "/legal/reporting",
  },
} as const;

export function SiteFooter() {
  const t = useTranslations("site.footer");
  return (
    <footer data-tone="ink" className="bg-canvas">
      <div className="page-width page-gutter pt-20 pb-[max(2.5rem,env(safe-area-inset-bottom))] lg:pt-28">
        <div className="grid gap-x-8 gap-y-14 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Wordmark className="h-7" />
            <p className="mt-6 max-w-[24ch] font-display text-[1.375rem] leading-snug font-light text-ink-soft">{t("line")}</p>
          </div>
          <nav aria-label={t("label")} className="grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-4 lg:col-span-8">
            {(Object.keys(groups) as (keyof typeof groups)[]).map((group) => (
              <div key={group}>
                <h2 className="type-small text-muted">{t(`groups.${group}`)}</h2>
                <ul className="mt-3 grid">
                  {Object.entries(groups[group]).map(([key, href]) => (
                    <li key={key}>
                      <Link href={href} className="inline-block py-1.5 text-[0.9375rem] decoration-ornament underline-offset-4 hover:underline">
                        {t(`links.${key as "safety"}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-20 flex flex-wrap items-center justify-between gap-x-10 gap-y-4 border-t border-line pt-6">
          <p className="font-medium">{t("emergency", { number: regions[homeRegion].emergencyNumber })}</p>
          <LanguageSwitcher />
        </div>
        <div className="mt-8 flex items-end justify-between gap-10">
          <div className="type-caption grid max-w-2xl gap-1.5 text-muted">
            <p>{t("imagery")}</p>
            <p>{t("draft")}</p>
            <p className="mt-3">{t("adults", { year: String(new Date().getFullYear()) })}</p>
          </div>
          <Monogram className="hidden h-12 shrink-0 text-line-strong sm:block" />
        </div>
      </div>
    </footer>
  );
}
