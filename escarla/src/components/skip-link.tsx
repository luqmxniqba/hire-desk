import { useTranslations } from "next-intl";

export function SkipLink() {
  const t = useTranslations("common");
  return (
    <a
      href="#content"
      data-tone="ink"
      className="fixed start-4 top-4 z-60 -translate-y-24 rounded-sm bg-raised px-5 py-3 font-medium text-ink opacity-0 focus:translate-y-0 focus:opacity-100"
    >
      {t("skip")}
    </a>
  );
}
