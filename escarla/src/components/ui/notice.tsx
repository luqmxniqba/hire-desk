import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const tones = {
  neutral: "border-line-strong bg-sunk",
  caution: "border-caution bg-caution-soft",
  danger: "border-danger bg-danger-soft",
  positive: "border-positive bg-positive-soft",
} as const;

/** Something the reader needs to know, set into the page rather than floating over it. */
export function Notice({
  tone = "neutral", title, role, className, children, action,
}: {
  tone?: keyof typeof tones;
  title?: ReactNode;
  role?: "status" | "alert";
  className?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div role={role} data-notice="" className={cn("border-s-2 px-5 py-4 text-ink", tones[tone], className)}>
      {title ? <p className="font-medium">{title}</p> : null}
      {children ? <div className={cn("type-small text-ink-soft", title && "mt-1")}>{children}</div> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
