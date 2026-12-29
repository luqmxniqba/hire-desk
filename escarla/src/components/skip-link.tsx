import { useTranslations } from "next-intl";

export function SkipLink() {
  const t = useTranslations("common");
  return (
    <a
      href="#content"
      data-tone="ink"
      className="fixed start-4 top-4 z-60 -translate-y-24 rounded-sm bg-raised px-5 py-3 font-medium text-ink focus:translate-y-0"
    >
      {t("skip")}
    </a>
  );
}
