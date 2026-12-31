import { NextIntlClientProvider } from "next-intl";
import { clientMessages } from "@/i18n/client-messages";

/** Settings carries its own wording, so the rest of the app does not have to. */
export default async function SettingsLayout({ children }: LayoutProps<"/[locale]/settings">) {
  return (
    <NextIntlClientProvider messages={await clientMessages("common", "settings", "billing", "membership", "vocabulary")}>
      {children}
    </NextIntlClientProvider>
  );
}
