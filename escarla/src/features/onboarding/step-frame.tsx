import { Check, ChevronDown } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { FinishLater } from "./finish-later";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { stepIndex, steps, type Step } from "./steps";

/** Ink on one side says what this step is and why it is asked. Ivory on the other takes the answer. */
export async function StepFrame({ step, reached, children }: { step: Step; reached: string; children: ReactNode }) {
  const t = await getTranslations("onboarding");
  const furthest = stepIndex(reached);
  const why = t(`steps.${step}.why`);
  // The two steps that ask for something the law treats with special care explain themselves unprompted.
  const open = step === "about" || step === "identity";
  return (
    <div className="lg:grid lg:min-h-svh lg:grid-cols-[minmax(22rem,5fr)_minmax(0,8fr)]">
      <div data-tone="ink" className="bg-canvas">
        <div className="page-gutter flex flex-col pb-9 lg:sticky lg:top-0 lg:h-[calc(100svh-var(--banner))] lg:pb-12">
          <div className="flex h-20 items-center justify-between lg:h-28">
            <Wordmark small className="h-[1.05rem] w-auto" title="Escarla" />
            <FinishLater />
          </div>
          <div className="lg:my-auto">
            <p className="figures-tabular type-small text-ornament-text">
              {t("progress", { current: steps.indexOf(step) + 1, total: steps.length })}
            </p>
            <h1 className="type-display mt-3">{t(`steps.${step}.title`)}</h1>
            <p className="type-lead mt-4 max-w-md text-ink-soft">{t(`steps.${step}.body`)}</p>
            <details open={open} className="group mt-7 max-w-md border-t border-line pt-4 lg:hidden">
              <summary className="flex min-h-8 list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden">
                {t("why")}
                <ChevronDown aria-hidden className="size-4 text-muted transition-transform group-open:rotate-180" strokeWidth={1.5} />
              </summary>
              <p className="type-small mt-2 text-ink-soft">{why}</p>
            </details>
            <div className="mt-9 hidden max-w-md border-t border-line pt-5 lg:block">
              <h2 className="type-small font-medium">{t("why")}</h2>
              <p className="mt-1.5 text-[0.9375rem] text-ink-soft">{why}</p>
            </div>
          </div>
          <nav aria-label={t("title")} className="mt-10 hidden lg:block">
            <ol className="type-small grid grid-cols-2 gap-x-6">
              {steps.map((name, index) => (
                <li key={name}>
                  {index <= furthest && name !== step ? (
                    <Link href={`/welcome/${name}`} className="flex min-h-9 items-center gap-2 text-muted hover:text-ink">
                      {t(`steps.${name}.name`)}
                      {index < furthest ? <Check aria-hidden className="size-3.5 text-ornament" strokeWidth={2} /> : null}
                    </Link>
                  ) : (
                    <span
                      aria-current={name === step ? "step" : undefined}
                      className={cn("flex min-h-9 items-center", name === step ? "text-ink" : "text-muted/60")}
                    >
                      {t(`steps.${name}.name`)}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </div>
      <main id="content" tabIndex={-1} className="flex min-w-0 flex-col outline-none">
        {children}
      </main>
    </div>
  );
}
