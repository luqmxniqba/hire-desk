import type { Metadata, Viewport } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Document } from "@/components/document";
import { clientMessages } from "@/i18n/client-messages";
import { routing } from "@/i18n/routing";
import { env } from "@/server/env";

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "site.meta" });
  return {
    metadataBase: new URL(env().siteUrl),
    title: { default: t("title"), template: t.raw("template") as string },
    description: t("description"),
    applicationName: "Escarla",
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: "Escarla", statusBarStyle: "default" },
    // Phone numbers in profiles and messages must never turn into links by themselves.
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#101010",
  interactiveWidget: "resizes-content",
};

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  return (
    <Document lang={locale}>
      <NextIntlClientProvider locale={locale} messages={await clientMessages("common")}>
        {children}
      </NextIntlClientProvider>
    </Document>
  );
}
