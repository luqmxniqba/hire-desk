import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { Document, requestNonce } from "@/components/document";
import { Providers } from "@/components/providers";
import { SkipLink } from "@/components/skip-link";
import { clientMessages } from "@/i18n/client-messages";

export const metadata: Metadata = {
  title: { default: "Demonstration tools · Escarla", template: "%s · Escarla demonstration" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#591C2B" };

/** English only and outside the localised routes. Every page here refuses to exist in live mode. */
export default async function DemoLayout({ children }: { children: ReactNode }) {
  return (
    <Document lang="en">
      <NextIntlClientProvider locale="en" messages={await clientMessages("common")}>
        <Providers nonce={await requestNonce()}>
          <SkipLink />
          <header data-tone="wine" className="bg-canvas">
            <div className="page-width page-gutter flex h-20 items-center justify-between gap-6">
              {/* The public site has its own document, so this is a full page load on purpose. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="-ms-1 inline-flex h-11 items-center px-1">
                <Wordmark small className="h-[1.05rem] w-auto" title="Escarla" />
              </a>
              <p className="type-small">Demonstration tools</p>
            </div>
          </header>
          <main id="content" tabIndex={-1} className="outline-none">
            {children}
          </main>
        </Providers>
      </NextIntlClientProvider>
    </Document>
  );
}
