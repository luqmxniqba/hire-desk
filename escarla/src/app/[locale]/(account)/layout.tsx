import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { Wordmark } from "@/components/brand/wordmark";
import { SignOutButton } from "@/components/app/sign-out-button";
import { DemoBanner } from "@/components/demo-banner";
import { requestNonce } from "@/components/document";
import { Providers } from "@/components/providers";
import { SkipLink } from "@/components/skip-link";
import { clientMessages } from "@/i18n/client-messages";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata;

/** For people whose account isn't open: everything they are still owed, and nothing they can't use. */
export default async function AccountLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <NextIntlClientProvider messages={await clientMessages("common", "app.accountStatus", "settings", "billing", "support", "profile", "vocabulary")}>
      <Providers nonce={await requestNonce()}>
        <SkipLink />
        <DemoBanner />
        <header className="border-b border-line">
          <div className="page-width page-gutter flex h-18 items-center justify-between">
            <Wordmark small className="h-4 w-auto" />
            <div><SignOutButton /></div>
          </div>
        </header>
        <main id="content" tabIndex={-1} className="page-width page-gutter w-full pt-8 pb-24 outline-none lg:pt-16">{children}</main>
      </Providers>
    </NextIntlClientProvider>
  );
}
