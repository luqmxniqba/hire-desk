"use client";

import { m } from "motion/react";
import { useTranslations } from "next-intl";
import { useSelectedLayoutSegment } from "next/navigation";
import { Moving } from "@/components/moving";
import { stepIndex, steps } from "./steps";

/** Lives in the layout, so the line grows from one step to the next instead of starting again. */
export function Progress() {
  const t = useTranslations("onboarding");
  const segment = useSelectedLayoutSegment() ?? steps[0];
  const done = segment === "verify" ? steps.length : stepIndex(segment) + 1;
  return (
    <div
      role="progressbar"
      aria-label={t("title")}
      aria-valuemin={1}
      aria-valuemax={steps.length}
      aria-valuenow={done}
      aria-valuetext={t("progress", { current: done, total: steps.length })}
      className="fixed inset-x-0 top-0 z-30 h-[3px] bg-obsidian/40"
    >
      <Moving>
        <m.div
          className="h-full origin-left bg-champagne"
          initial={false}
          animate={{ scaleX: done / steps.length }}
          transition={{ duration: 0.7, ease: [0.2, 0.7, 0.1, 1] }}
        />
      </Moving>
    </div>
  );
}
