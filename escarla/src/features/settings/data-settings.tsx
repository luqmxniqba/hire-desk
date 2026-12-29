"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Part } from "./part";
import { PasswordCheck } from "./password-field";

/** The file comes straight from the server to the member's device. Nothing is emailed or left at a link. */
export function DownloadData({ demo }: { demo: string | null }) {
  const t = useTranslations("settings.data.export");
  const c = useTranslations("common");
  const locale = useLocale();
  const [state, setState] = useState<"idle" | "working" | "done">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setState("working");
    setProblem(null);
    try {
      const response = await fetch("/api/account/export", {
        method: "POST",
        headers: { "content-type": "application/json", "x-escarla-locale": locale },
        body: JSON.stringify({ password: new FormData(form).get("password") }),
      });
      if (!response.ok) {
        setProblem(((await response.json()) as { error: string }).error);
        setState("idle");
        return;
      }
      const address = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = address;
      link.download = `escarla-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(address), 10_000);
      form.reset();
      setState("done");
    } catch {
      setProblem(navigator.onLine ? c("error.title") : c("offline.title"));
      setState("idle");
    }
  };

  return (
    <Part title={t("title")} body={t("body")}>
      <form onSubmit={submit} noValidate className="grid max-w-md gap-6">
        <PasswordCheck label={t("password")} error={problem ?? undefined} demo={demo} />
        <Button type="submit" pending={state === "working"} className="justify-self-start">{t("submit")}</Button>
        {state === "done" ? <Notice tone="positive" role="status">{t("done")}</Notice> : null}
      </form>
    </Part>
  );
}
