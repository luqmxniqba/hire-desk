import { NextIntlClientProvider } from "next-intl";
import { DemoBanner } from "@/components/demo-banner";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { SkipLink } from "@/components/skip-link";
import { clientMessages } from "@/i18n/client-messages";
import { currentSession } from "@/server/auth";

export default async function SiteLayout({ children }: LayoutProps<"/[locale]">) {
  const session = await currentSession();
  return (
    <NextIntlClientProvider
      messages={await clientMessages("common", "site.nav", "site.contact", "site.help", "home.veil", "membership", "vocabulary.plan")}
    >
      <SkipLink />
      <DemoBanner />
      <SiteHeader signedIn={session !== null} />
      <main id="content" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <SiteFooter />
    </NextIntlClientProvider>
  );
}
