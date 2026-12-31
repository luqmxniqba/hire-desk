"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { useToast } from "@/components/ui/toast";
import type { ActionResult } from "@/lib/result";

/**
 * Choices that save as they are made. The switch moves at once; if the server says no it goes back
 * to where it was, with the reason.
 */
export function useAutosave<T extends Record<string, unknown>>(
  initial: T,
  action: (input: Partial<T>) => Promise<ActionResult<unknown>>,
) {
  const [values, setValues] = useState(initial);
  const show = useToast();
  const t = useTranslations("settings");
  const c = useTranslations("common");
  const change = useCallback(
    async (patch: Partial<T>) => {
      let before: Partial<T> = {};
      setValues((current) => {
        before = Object.fromEntries(Object.keys(patch).map((key) => [key, current[key]])) as Partial<T>;
        return { ...current, ...patch };
      });
      let problem: string | null = null;
      try {
        const result = await action(patch);
        if (!result.ok) problem = result.error;
      } catch {
        problem = navigator.onLine ? c("error.title") : c("offline.title");
      }
      if (problem) {
        setValues((current) => ({ ...current, ...before }));
        show(problem, { tone: "danger" });
      } else show(t("saved"));
    },
    [action, c, show, t],
  );
  return { values, change };
}
