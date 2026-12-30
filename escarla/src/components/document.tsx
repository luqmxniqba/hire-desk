import localFont from "next/font/local";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "@/styles/globals.css";

const editorial = localFont({
  src: [
    { path: "../fonts/escarla-display-normal.woff2", style: "normal", weight: "300 500" },
    { path: "../fonts/escarla-display-italic.woff2", style: "italic", weight: "300 500" },
  ],
  variable: "--font-editorial",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

const interfaceFont = localFont({
  src: [
    { path: "../fonts/hanken-grotesk.woff2", style: "normal", weight: "100 900" },
    { path: "../fonts/hanken-grotesk-italic.woff2", style: "italic", weight: "100 900" },
  ],
  variable: "--font-interface",
  display: "swap",
  adjustFontFallback: "Arial",
});

/**
 * The letters of Polish, Romanian, Welsh, Turkish and other European names, in files of their own: a
 * browser fetches one only when a page has such a letter. The option has to be written out twice,
 * because the build reads it without running it.
 */
const editorialMore = localFont({
  src: [
    { path: "../fonts/escarla-display-more-normal.woff2", style: "normal", weight: "300 500" },
    { path: "../fonts/escarla-display-more-italic.woff2", style: "italic", weight: "300 500" },
  ],
  variable: "--font-editorial-more",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-0130, U+0132-0151, U+0154-017F, U+0218-021B, U+1E80-1E85, U+1E9E, U+1EF2-1EF3" }],
});

const interfaceMore = localFont({
  src: [
    { path: "../fonts/hanken-grotesk-more-normal.woff2", style: "normal", weight: "100 900" },
    { path: "../fonts/hanken-grotesk-more-italic.woff2", style: "italic", weight: "100 900" },
  ],
  variable: "--font-interface-more",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-0130, U+0132-0151, U+0154-017F, U+0218-021B, U+1E80-1E85, U+1E9E, U+1EF2-1EF3" }],
});

const typefaces = [editorial, editorialMore, interfaceFont, interfaceMore].map((face) => face.variable).join(" ");

export type SurfaceTone = "paper" | "ink" | "wine";

/** The html and body shared by the public site, the member app, administration and the demo tools. */
export function Document({ lang, tone = "paper", children }: { lang: string; tone?: SurfaceTone; children: ReactNode }) {
  return (
    <html lang={lang} className={typefaces}>
      <body data-tone={tone}>{children}</body>
    </html>
  );
}

/** The nonce for this request, for libraries that inject their own style or script tags. */
export async function requestNonce(): Promise<string | undefined> {
  return (await headers()).get("x-nonce") ?? undefined;
}
