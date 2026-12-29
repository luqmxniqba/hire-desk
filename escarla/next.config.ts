import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/**
 * Headers that never vary per request. The Content-Security-Policy is not here: it carries a
 * per-request nonce and is set in src/proxy.ts.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value:
      "accelerometer=(), autoplay=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  reactStrictMode: true,

  // Cache Components / partial prerendering stay off on purpose. Prerendered shells cannot carry
  // a per-request nonce, and this product prefers a strict CSP to a static shell. See docs/SECURITY.md.
  cacheComponents: false,

  // Only for the embedded demonstration database and native image processing.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "sharp"],
  outputFileTracingIncludes: {
    "/**": ["./supabase/migrations/**", "./demo/**", "./content/**", "./node_modules/@electric-sql/pglite/dist/*"],
  },

  images: {
    // Member photographs never go through the public optimiser. They are served by /api/media,
    // which checks who is asking. Only the site's own art direction passes through next/image.
    localPatterns: [{ pathname: "/images/**", search: "" }],
    formats: ["image/avif", "image/webp"],
    qualities: [72, 82],
    deviceSizes: [390, 640, 828, 1080, 1440, 1920, 2560],
  },

  // This application is self-contained even when it sits inside a larger repository.
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },

  experimental: {
    globalNotFound: true,
    agentUpgrade: false,
    serverActions: { bodySizeLimit: "1mb" },
  },

  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Belt and braces: robots.ts and page metadata say the same thing.
        source:
          "/:area(home|discover|members|connections|messages|notifications|profile|settings|support|welcome|admin|api|demo|account|places)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, noimageindex" }],
      },
      {
        source:
          "/es/:area(home|discover|members|connections|messages|notifications|profile|settings|support|welcome|account|places)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, noimageindex" }],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
