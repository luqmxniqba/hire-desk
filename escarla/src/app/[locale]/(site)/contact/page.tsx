import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHead } from "@/components/site/page-head";
import { ToastProvider } from "@/components/ui/toast";
import { ButtonLink } from "@/components/ui/button";
import { ContactForm } from "@/features/contact/contact-form";
import { contactTopics, type ContactTopic } from "@/features/contact/topics";
import { clientMessages } from "@/i18n/client-messages";
import { homeRegion, regions } from "@/i18n/config";
import { publicMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.contact");
  return publicMetadata({ locale: await getLocale(), path: "/contact", title: t("title"), description: t("lead") });
}

export default async function ContactPage({ searchParams }: PageProps<"/[locale]/contact">) {
  const t = await getTranslations("site.contact");
  const { topic, reference } = await searchParams;
  const chosen = contactTopics.find((value) => value === topic) as ContactTopic | undefined;
  const about = typeof reference === "string" && /^EH-\d{1,12}$/.test(reference) ? reference : undefined;
  return (
    <>
      <PageHead title={t("title")} lead={t("lead")} />
      <div className="page-width page-gutter grid gap-x-8 gap-y-16 pb-32 lg:grid-cols-12">
        <section className="border-t border-line-strong pt-8 lg:col-span-4">
          <h2 className="type-heading">{t("memberTitle")}</h2>
          <p className="mt-4 text-ink-soft">{t("memberBody")}</p>
          <ButtonLink href="/support" variant="outline" className="mt-6">
            {t("memberAction")}
          </ButtonLink>
        </section>
        <section className="border-t border-line-strong pt-8 lg:col-span-7 lg:col-start-6">
          <h2 className="type-heading mb-8">{t("formTitle")}</h2>
          <NextIntlClientProvider messages={await clientMessages("common", "site.contact", "vocabulary.reportCategory")}>
            <ToastProvider>
              <ContactForm topic={chosen} about={about} emergency={regions[homeRegion].emergencyNumber} />
            </ToastProvider>
          </NextIntlClientProvider>
        </section>
      </div>
    </>
  );
}
