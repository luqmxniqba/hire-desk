import type { MetadataRoute } from "next";
import { defaultLocale, localeDetails, locales } from "@/i18n/config";
import { getPathname } from "@/i18n/navigation";
import { helpArticles, legalDocuments } from "@/server/content";
import { env, isDemo } from "@/server/env";

// Worked out when asked for, because the answer depends on how this server runs and not on where it was built.
export const dynamic = "force-dynamic";

/** Public pages in every language. Member profiles are never listed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (isDemo()) return [];
  const { siteUrl } = env();
  const articles = await helpArticles(defaultLocale);
  const pages = [
    "/",
    "/membership",
    "/safety",
    "/help",
    "/contact",
    ...legalDocuments.map((name) => `/legal/${name}`),
    ...articles.map(({ slug }) => `/help/${slug}`),
  ];
  const address = (locale: (typeof locales)[number], href: string) => `${siteUrl}${getPathname({ locale, href })}`;
  return pages.flatMap((href) =>
    locales.map((locale) => ({
      url: address(locale, href),
      alternates: {
        languages: Object.fromEntries(locales.map((other) => [localeDetails[other].intl, address(other, href)])),
      },
    })),
  );
}
