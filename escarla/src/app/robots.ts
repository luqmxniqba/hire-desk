import type { MetadataRoute } from "next";
import { locales, defaultLocale } from "@/i18n/config";
import { env, isDemo } from "@/server/env";

const privateAreas = [
  "home",
  "discover",
  // With its slash, because these rules match beginnings and /membership is public.
  "members/",
  "connections",
  "messages",
  "notifications",
  "profile",
  "settings",
  "support",
  "places",
  "welcome",
  "account",
  "join/verify",
  "sign-in",
  "forgot",
  "reset",
];

// Worked out when asked for, because the answer depends on how this server runs and not on where it was built.
export const dynamic = "force-dynamic";

/** Only the public pages may be crawled. A demonstration must not appear in search results at all. */
export default function robots(): MetadataRoute.Robots {
  if (isDemo()) return { rules: { userAgent: "*", disallow: "/" } };
  const prefixes = locales.map((locale) => (locale === defaultLocale ? "" : `/${locale}`));
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api", "/demo", ...prefixes.flatMap((prefix) => privateAreas.map((area) => `${prefix}/${area}`))],
    },
    sitemap: `${env().siteUrl}/sitemap.xml`,
  };
}
