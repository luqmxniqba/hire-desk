import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { Document, requestNonce } from "@/components/document";
import { Providers } from "@/components/providers";
import { clientMessages } from "@/i18n/client-messages";

export const metadata: Metadata = {
  title: { default: "Administration · Escarla", template: "%s · Escarla administration" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F7F3ED" };

/** The bare document. Who may come in is decided one level down, so a refusal still has a page to appear on. */
export default async function AdministrationDocument({ children }: { children: ReactNode }) {
  return (
    <Document lang="en">
      <NextIntlClientProvider locale="en" messages={await clientMessages("common")}>
        <Providers nonce={await requestNonce()}>{children}</Providers>
      </NextIntlClientProvider>
    </Document>
  );
}
