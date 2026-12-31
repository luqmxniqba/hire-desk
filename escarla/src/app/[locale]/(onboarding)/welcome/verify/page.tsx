import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";
import { Photograph } from "@/components/site/photograph";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { StartCheck } from "@/features/onboarding/start-check";
import { redirect } from "@/i18n/navigation";
import { env } from "@/server/env";
import { verificationState } from "@/server/verification";
import { requireViewer } from "@/server/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding.verify");
  return { title: t("title") };
}

export default async function VerifyPage() {
  const viewer = await requireViewer();
  if (viewer.verified) return redirect({ href: "/home", locale: await getLocale() });
  const state = await verificationState(viewer);
  const asked = state === "requested";
  // Somebody whose account is limited does a check only when the safety team has asked for it.
  if (viewer.status === "restricted" && !asked) return redirect({ href: "/account/status", locale: await getLocale() });
  const t = await getTranslations("onboarding.verify");
  const s = await getTranslations("app.status");
  const waiting = state === "needs_review";
  return (
    <main id="content" tabIndex={-1} data-tone="ink" className="grid min-h-svh bg-canvas outline-none lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="page-gutter flex flex-col pb-16">
        <div className="flex h-20 items-center lg:h-28">
          <Wordmark small className="h-[1.05rem] w-auto" title="Escarla" />
        </div>
        <div className="my-auto max-w-xl py-8">
          <h1 className="type-display">{t("title")}</h1>
          <p className="type-lead mt-5 text-ink-soft">{asked ? t("askedBody") : t("body")}</p>
          <ol className="mt-10 border-t border-line">
            {(["document", "face", "result"] as const).map((name, index) => (
              <li key={name} className="flex gap-6 border-b border-line py-4">
                <span aria-hidden className="figures-tabular w-4 shrink-0 font-display text-[1.25rem] leading-snug text-ornament-text">
                  {index + 1}
                </span>
                {t(`steps.${name}`)}
              </li>
            ))}
          </ol>
          <div className="mt-10">
            {waiting ? (
              <Notice>{s("verifyPending")}</Notice>
            ) : env().verificationProvider === "none" ? (
              <Notice tone="caution">{t("unavailable")}</Notice>
            ) : (
              <StartCheck />
            )}
          </div>
          {env().verificationProvider === "simulated" && !waiting ? (
            <p className="type-small mt-4 text-ornament-text">{t("demo")}</p>
          ) : null}
          <div className="mt-8 border-t border-line pt-5">
            <ButtonLink href="/home" variant="quiet">
              {t("later")}
            </ButtonLink>
            <p className="type-small text-muted">{t("laterBody")}</p>
          </div>
        </div>
      </div>
      <div className="relative hidden lg:block">
        <Photograph name="key" alt="" fill sizes="42vw" className="object-cover" />
      </div>
    </main>
  );
}
