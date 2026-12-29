"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ClosingPage } from "./closing-page";
import { Button, ButtonLink } from "./ui/button";

/** What a member sees when a page fails. The reference matches the server log; the cause stays there. */
export function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("common.error");
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <ClosingPage
      title={t("title")}
      actions={
        <>
          <Button onClick={reset}>{t("retry")}</Button>
          <ButtonLink href="/" variant="outline">
            {t("home")}
          </ButtonLink>
        </>
      }
    >
      <p>{t("body")}</p>
      {error.digest ? <p className="type-small mt-4 text-muted">{t("reference", { code: error.digest })}</p> : null}
    </ClosingPage>
  );
}
