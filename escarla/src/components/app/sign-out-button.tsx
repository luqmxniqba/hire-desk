"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/use-action";
import { signOut } from "@/features/auth/actions";

export function SignOutButton() {
  const t = useTranslations("common.actions");
  const { run, pending } = useAction(signOut, { toast: true });
  return (
    <button type="button" disabled={pending} onClick={() => run({})} className="flex min-h-14 w-full items-center gap-4">
      <LogOut aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
      {t("signOut")}
    </button>
  );
}
