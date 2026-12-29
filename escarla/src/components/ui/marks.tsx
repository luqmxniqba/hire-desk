import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";

/**
 * Says that a check was passed, not that a person is safe. The wording and the note beside it on
 * a profile are deliberate; see "What the mark means" in the safety centre.
 */
export function VerifiedMark({ className, compact = false }: { className?: string; compact?: boolean }) {
  const t = useTranslations("app.verified");
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <svg aria-hidden viewBox="0 0 20 20" className="size-[1.1em] shrink-0 fill-none stroke-ornament">
        <circle cx="10" cy="10" r="8.6" strokeWidth="1.2" />
        <path d="m6.3 10.2 2.5 2.5 4.9-5.2" strokeWidth="1.4" />
      </svg>
      {compact ? <span className="sr-only">{t("label")}</span> : <span>{t("label")}</span>}
    </span>
  );
}

/** Every fictional member carries this, everywhere they appear. Beside other controls on a narrow picture it says it shorter. */
export function DemoTag({ className }: { className?: string }) {
  const t = useTranslations("common.demo");
  return (
    <span className={cn("inline-flex items-center rounded-xs border border-current/40 px-1.5 py-0.5 text-[0.75rem] leading-none whitespace-nowrap", className)}>
      <span className="@max-[13.5rem]:hidden">{t("profile")}</span>
      <span className="hidden @max-[13.5rem]:inline">{t("profileShort")}</span>
    </span>
  );
}
