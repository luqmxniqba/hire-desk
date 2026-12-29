"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import type { ActionResult } from "@/lib/result";
import { earlierStep, type Step } from "./steps";

/** The form around one step: its error, its sticky Back and Continue, and where the cursor lands. */
export function StepForm({ step, action, submit, skip, children }: {
  step: Step;
  action: (input?: FormData | Record<string, unknown>) => Promise<ActionResult<unknown>>;
  submit?: string;
  /** Lets somebody leave optional questions for another day. */
  skip?: string;
  children: (errors: Record<string, string>) => ReactNode;
}) {
  const t = useTranslations("onboarding");
  const { onSubmit, pending, error, fields } = useAction(action);
  const back = earlierStep(step);
  const form = useRef<HTMLFormElement>(null);

  // Take the reader to the first thing that needs changing.
  useEffect(() => {
    if (!error) return;
    const target = form.current?.querySelector<HTMLElement>("[aria-invalid=true], [role=alert]");
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (target?.matches("input, textarea, select")) target.focus({ preventScroll: true });
  }, [error, fields]);

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="flex grow flex-col">
      <div key={step} className="page-gutter mx-auto w-full max-w-[46rem] grow animate-rise-in py-10 lg:content-center lg:py-20">
        {error ? (
          <Notice tone="danger" role="alert" className="mb-9">
            {error}
          </Notice>
        ) : null}
        {children(fields)}
      </div>
      <div className="sticky bottom-0 z-20 border-t border-line bg-canvas/97 pb-[env(safe-area-inset-bottom)]">
        <div className="page-gutter mx-auto flex h-20 w-full max-w-[46rem] items-center justify-between gap-4">
          {back ? (
            <ButtonLink href={`/welcome/${back}`} variant="quiet">
              {t("back")}
            </ButtonLink>
          ) : (
            <span />
          )}
          <span className="flex items-center gap-6">
            {skip ? (
              <Button type="submit" variant="quiet" disabled={pending} className="max-xs:hidden">
                {skip}
              </Button>
            ) : null}
            <Button type="submit" pending={pending} className="min-w-36">
              {submit ?? t("continue")}
            </Button>
          </span>
        </div>
      </div>
    </form>
  );
}
