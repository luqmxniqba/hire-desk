import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { DemoBanner } from "@/components/demo-banner";
import { requestNonce } from "@/components/document";
import { Providers } from "@/components/providers";
import { SkipLink } from "@/components/skip-link";
import { Progress } from "@/features/onboarding/progress";
import { clientMessages } from "@/i18n/client-messages";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = privateMetadata;

export default async function OnboardingLayout({ children }: LayoutProps<"/[locale]">) {
  const messages = await clientMessages(
    "common", "onboarding", "vocabulary", "profile.fields", "profile.photos", "profile.assist", "app.photo",
    "settings.privacy", "settings.notifications",
  );
  return (
    <NextIntlClientProvider messages={messages}>
      <Providers nonce={await requestNonce()}>
        <SkipLink />
        <Progress />
        <DemoBanner />
        {children}
      </Providers>
    </NextIntlClientProvider>
  );
}
