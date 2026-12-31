import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { settingsSections } from "@/features/settings/sections";
import { Link } from "@/i18n/navigation";
import { privateMetadata } from "@/lib/seo";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { ...privateMetadata, title: t("title") };
}

export default async function SettingsPage() {
  await requireViewer();
  const t = await getTranslations("settings");
  return (
    <div className="page-gutter mx-auto w-full max-w-4xl pt-8 pb-16 lg:pt-16 lg:pb-28">
      <h1 className="type-display">{t("title")}</h1>
      <ul className="mt-8 divide-y divide-line border-y border-line lg:mt-12">
        {settingsSections.map(({ key, href }) => (
          <li key={key}>
            <Link href={href} className="group flex min-h-20 items-center gap-6 py-4">
              <span className="grow">
                <span className="type-title block">{t(`sections.${key}.title`)}</span>
                <span className="mt-0.5 block text-muted">{t(`sections.${key}.body`)}</span>
              </span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" strokeWidth={1.5} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
