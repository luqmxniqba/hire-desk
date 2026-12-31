import { useTranslations } from "next-intl";
import { isDemo } from "@/server/env";

/** Shown on every page while the site runs on sample data. It cannot be dismissed, on purpose. */
export function DemoBanner() {
  const t = useTranslations("common.demo");
  if (!isDemo()) return null;
  return (
    <aside data-tone="wine" data-demo-banner aria-label={t("label")} className="bg-canvas">
      {/* On a phone every line counts: the link carries the word, and follows on from the sentence. */}
      <div className="page-width page-gutter flex items-center justify-between gap-x-8 py-2.5 type-caption max-sm:block max-sm:py-2">
        <p className="max-sm:inline">
          {t.rich("banner", { lead: (words) => <span className="max-sm:sr-only">{words}</span> })}{" "}
        </p>
        {/* Outside the localised routes, so a plain link. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/demo" className="relative shrink-0 font-medium underline underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-3">
          {t("tools")}
        </a>
      </div>
    </aside>
  );
}
