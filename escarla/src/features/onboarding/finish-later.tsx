"use client";

import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/use-action";
import { signOut } from "@/features/auth/actions";

/** Every step is saved as it is completed, so leaving is safe. */
export function FinishLater() {
  const t = useTranslations("onboarding");
  const { run, pending } = useAction(signOut, { toast: true });
  return (
    <button
      type="button"
      disabled={pending}
      title={t("laterNote")}
      onClick={() => run({})}
      className="type-small min-h-11 text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
    >
      {t("later")}
    </button>
  );
}
