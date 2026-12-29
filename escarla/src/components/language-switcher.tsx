"use client";

import { useLocale, useTranslations } from "next-intl";
import { localeDetails, locales } from "@/i18n/config";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

/** Each language named in itself, so nobody has to read the current one to leave it. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations("common");
  const current = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={t("language")} className={className}>
      <ul className="flex gap-5 type-small">
        {locales.map((locale) => (
          <li key={locale}>
            <Link
              href={pathname}
              locale={locale}
              lang={locale}
              hrefLang={locale}
              prefetch={false}
              aria-current={locale === current ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center underline-offset-4 hover:underline",
                locale === current ? "text-ink underline decoration-ornament" : "text-muted",
              )}
            >
              {localeDetails[locale].name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
