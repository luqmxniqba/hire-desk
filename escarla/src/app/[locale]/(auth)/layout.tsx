import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { DemoBanner } from "@/components/demo-banner";
import { requestNonce } from "@/components/document";
import { Providers } from "@/components/providers";
import { SkipLink } from "@/components/skip-link";
import { clientMessages } from "@/i18n/client-messages";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata;

export default async function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <NextIntlClientProvider messages={await clientMessages("common", "auth")}>
      <Providers nonce={await requestNonce()}>
        <SkipLink />
        <DemoBanner />
        {children}
      </Providers>
    </NextIntlClientProvider>
  );
}
