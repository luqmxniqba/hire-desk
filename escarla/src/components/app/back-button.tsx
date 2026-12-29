"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

/** Whether the page before this one was ours. A page opened from an email or a new tab has nothing of ours behind it. */
function cameFromHere(): boolean {
  const { navigation } = window as { navigation?: { canGoBack: boolean } };
  if (navigation) return navigation.canGoBack;
  return window.history.length > 1 && document.referrer.startsWith(window.location.origin);
}

/** Goes back to where the member was, keeping their place in the list; opened cold, goes to `fallback`. */
export function BackButton({ fallback, className }: { fallback: string; className?: string }) {
  const t = useTranslations("common.actions");
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label={t("back")}
      onClick={() => {
        if (cameFromHere()) router.back();
        else router.push(fallback);
      }}
      className={cn("grid size-11 shrink-0 place-items-center rounded-full", className)}
    >
      <ArrowLeft aria-hidden className="size-5" strokeWidth={1.5} />
    </button>
  );
}
