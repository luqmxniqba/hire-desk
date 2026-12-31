"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { settingsSections } from "./sections";

export function SettingsNav() {
  const t = useTranslations("settings");
  const path = usePathname();
  return (
    <nav aria-label={t("title")} className="sticky top-28">
      <ul className="border-t border-line">
        {settingsSections.map(({ key, href }) => {
          const current = path === href || path.startsWith(`${href}/`);
          return (
            <li key={key} className="border-b border-line">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn("flex min-h-12 items-center transition-colors", current ? "font-medium text-ink" : "text-muted hover:text-ink")}
              >
                {t(`sections.${key}.title`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
