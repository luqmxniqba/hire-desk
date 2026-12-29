"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useAction } from "@/components/ui/use-action";
import { startVerification } from "./actions";

/** A full page load, because the check happens on somebody else's site. */
export function StartCheck() {
  const t = useTranslations("onboarding.verify");
  const { run, pending, error } = useAction(startVerification, { onSuccess: ({ url }) => window.location.assign(url) });
  return (
    <>
      {error ? (
        <Notice tone="danger" role="alert" className="mb-6">
          {error}
        </Notice>
      ) : null}
      <Button size="lg" pending={pending} onClick={() => run({})}>
        {t("start")}
      </Button>
    </>
  );
}
