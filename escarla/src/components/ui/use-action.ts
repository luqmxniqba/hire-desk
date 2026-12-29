"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { ActionResult } from "@/lib/result";
import { useToast } from "./toast";

type Action<T> = (input?: FormData | Record<string, unknown>) => Promise<ActionResult<T>>;

/**
 * Takes the reader to the first field that needs changing, or to the notice at the top when no one
 * field is to blame.
 */
function showFirstProblem(form: HTMLElement) {
  const found = [...form.querySelectorAll<HTMLElement>("[aria-invalid=true], [role=alert]")];
  const problem = found.find((element) => !element.hasAttribute("data-notice")) ?? found[0];
  if (!problem) return;
  const inputs = "input, textarea, select";
  const input = problem.matches(inputs) ? problem : problem.closest("fieldset")?.querySelector<HTMLElement>(inputs);
  input?.focus({ preventScroll: true });
  // Clear of whatever is fixed to the top and the bottom of the screen.
  const { top, bottom } = problem.getBoundingClientRect();
  if (top > 96 && bottom < window.innerHeight - 176) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  problem.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
}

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
  const form = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (error && form.current) showFirstProblem(form.current);
  }, [error, fields]);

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
      form.current = event.currentTarget;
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
