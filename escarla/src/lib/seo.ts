import type { Metadata } from "next";
import { defaultLocale, localeDetails, locales, type Locale } from "@/i18n/config";
import { getPathname } from "@/i18n/navigation";

/** Canonical address, language alternatives and sharing details for a public page. */
export function publicMetadata({ locale, path, title, description }: {
  locale: Locale;
  path: string;
  title?: string;
  description?: string;
}): Metadata {
  const address = (language: Locale) => getPathname({ locale: language, href: path });
  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    alternates: {
      canonical: address(locale),
      languages: {
        ...Object.fromEntries(locales.map((language) => [localeDetails[language].intl, address(language)])),
        "x-default": address(defaultLocale),
      },
    },
    openGraph: {
      type: "website",
      siteName: "Escarla",
      locale: localeDetails[locale].openGraph,
      url: address(locale),
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
    },
  };
}

/** For everything behind sign-in, and the pages that lead to it. */
export const privateMetadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, noimageindex: true, nosnippet: true },
};
