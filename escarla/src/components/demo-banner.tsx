import { useTranslations } from "next-intl";
import { isDemo } from "@/server/env";

/** Shown on every page while the site runs on sample data. It cannot be dismissed, on purpose. */
export function DemoBanner() {
  const t = useTranslations("common.demo");
  if (!isDemo()) return null;
  return (
    <aside data-tone="wine" aria-label={t("label")} className="bg-canvas">
      <div className="page-width page-gutter flex flex-wrap items-center justify-between gap-x-8 gap-y-1 py-2.5 type-caption">
        <p>{t("banner")}</p>
        {/* Outside the localised routes, so a plain link. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/demo" className="font-medium underline underline-offset-4">
          {t("tools")}
        </a>
      </div>
    </aside>
  );
}
