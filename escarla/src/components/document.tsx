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

export type SurfaceTone = "paper" | "ink" | "wine";

/** The html and body shared by the public site, the member app, administration and the demo tools. */
export function Document({ lang, tone = "paper", children }: { lang: string; tone?: SurfaceTone; children: ReactNode }) {
  return (
    <html lang={lang} className={`${editorial.variable} ${interfaceFont.variable}`} data-scroll-behavior="smooth">
      <body data-tone={tone}>{children}</body>
    </html>
  );
}

/** The nonce for this request, for libraries that inject their own style or script tags. */
export async function requestNonce(): Promise<string | undefined> {
  return (await headers()).get("x-nonce") ?? undefined;
}
