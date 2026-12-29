import { NextIntlClientProvider } from "next-intl";
import { clientMessages } from "@/i18n/client-messages";

export default async function SupportLayout({ children }: LayoutProps<"/[locale]/support">) {
  return (
    <NextIntlClientProvider messages={await clientMessages("common", "support", "profile", "vocabulary")}>
      <div className="page-width page-gutter w-full pt-4 pb-20 lg:pt-10 lg:pb-32">{children}</div>
    </NextIntlClientProvider>
  );
}
