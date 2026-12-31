import type { MetadataRoute } from "next";
import { locales } from "@/i18n/config";
import { withLocale } from "@/i18n/paths";
import { memberAreas } from "@/lib/areas";
import { env, isDemo } from "@/server/env";

const privateAreas = [
  // These rules match beginnings, and /membership is public.
  ...memberAreas.map((area) => (area === "members" ? "members/" : area)),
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
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api", "/demo", ...locales.flatMap((locale) => privateAreas.map((area) => withLocale(`/${area}`, locale)))],
    },
    sitemap: `${env().siteUrl}/sitemap.xml`,
  };
}
