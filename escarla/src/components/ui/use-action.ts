"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState, useTransition, type FormEvent } from "react";
import type { ActionResult } from "@/lib/result";
import { useToast } from "./toast";

type Action<T> = (input?: FormData | Record<string, unknown>) => Promise<ActionResult<T>>;

/**
 * Runs a server action and keeps what the interface needs to know about it. Forms use `onSubmit`,
 * which leaves what the person typed in place when something needs correcting.
 */
export function useAction<T>(
  action: Action<T>,
  options: { onSuccess?: (data: T) => void; onRefusal?: (code: string, detail?: string) => boolean | void; toast?: boolean } = {},
) {
  const show = useToast();
  const t = useTranslations("common");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const { onSuccess, onRefusal, toast = false } = options;

  const run = useCallback(
    (input?: FormData | Record<string, unknown>) => {
      start(async () => {
        let result: ActionResult<T>;
        try {
          result = await action(input);
        } catch {
          // The request never arrived, or never came back.
          result = { ok: false, code: "unexpected", error: navigator.onLine ? t("error.title") : t("offline.title") };
        }
        if (result.ok) {
          setError(null);
          setFields({});
          onSuccess?.(result.data);
          return;
        }
        if (onRefusal?.(result.code, result.detail)) return;
        setFields(result.fields ?? {});
        setError(result.error);
        if (toast) show(result.error, { tone: "danger" });
      });
    },
    [action, onSuccess, onRefusal, show, t, toast],
  );

  const onSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      run(new FormData(event.currentTarget, submitter));
    },
    [run],
  );

  const reset = useCallback(() => {
    setError(null);
    setFields({});
  }, []);

  return { run, onSubmit, pending, error, fields, reset };
}
