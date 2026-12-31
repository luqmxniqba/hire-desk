"use client";

import { useTranslations } from "next-intl";
import { Field, PasswordInput } from "@/components/ui/field";

/** "Your password, please" before anything serious, with the demonstration's own password at hand. */
export function PasswordCheck({ label, error, demo, name = "password", autoFocus }: {
  label: string;
  error?: string;
  /** Set only in the demonstration, for the fictional people. */
  demo: string | null;
  name?: string;
  autoFocus?: boolean;
}) {
  const t = useTranslations("common.demo");
  return (
    <Field label={label} error={error} hint={demo ? t("password", { password: demo }) : undefined}>
      <PasswordInput name={name} autoComplete="current-password" required autoFocus={autoFocus} />
    </Field>
  );
}
