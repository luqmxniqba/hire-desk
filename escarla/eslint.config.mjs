import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "next/link", message: "Use Link from @/i18n/navigation so locale prefixes are kept." },
            { name: "next-intl", importNames: ["useFormatter"], message: "Use useFormat from @/i18n/format: it formats by market." },
            { name: "next-intl/server", importNames: ["getFormatter"], message: "Use regionalFormat from @/i18n/format." },
          ],
        },
      ],
    },
  },
  {
    // Whatever runs in the browser. src/lib/plain-http.ts says why.
    files: ["src/components/**", "src/features/**/*.tsx", "src/features/**/use-*.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "crypto", property: "randomUUID", message: "Use newId from @/lib/plain-http: browsers leave this out at a plain http address." },
        { object: "navigator", property: "clipboard", message: "Use copyText from @/lib/plain-http: browsers leave this out at a plain http address." },
      ],
    },
  },
  {
    // The administration area is English-only and sits outside the locale segment.
    files: ["src/app/admin/**", "src/features/admin/**", "src/app/global-not-found.tsx"],
    rules: { "no-restricted-imports": "off" },
  },
  {
    files: ["scripts/**", "tests/**"],
    // The browser tests hand people out through a function Playwright calls `use`, which is no hook.
    rules: { "no-console": "off", "react-hooks/rules-of-hooks": "off" },
  },
  globalIgnores([".next/**", "out/**", "next-env.d.ts", "src/server/db/types.generated.ts", ".data/**"]),
]);
