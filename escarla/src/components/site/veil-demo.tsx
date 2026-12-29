"use client";

import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

/**
 * The veil, for visitors to try. One illustrated profile, seen first by a member and then by a
 * connection; the photograph itself is rendered on the server and passed in.
 */
export function VeilDemo({ photograph, veil }: { photograph: ReactNode; veil: string }) {
  const t = useTranslations("home.veil");
  const [view, setView] = useState<"member" | "connection">("member");
  const lifted = view === "connection";
  return (
    <div className="grid gap-7">
      <fieldset>
        <legend className="type-small text-muted">{t("legend")}</legend>
        <div className="mt-3 inline-grid grid-cols-2 border border-line-strong">
          {(["member", "connection"] as const).map((option) => (
            <label
              key={option}
              className="cursor-pointer px-5 py-3 text-center text-[0.9375rem] transition-colors duration-300 has-checked:bg-ivory has-checked:text-burgundy has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-(--focus)"
            >
              <input
                type="radio"
                name="veil-view"
                className="sr-only"
                checked={view === option}
                onChange={() => setView(option)}
              />
              {t(option)}
            </label>
          ))}
        </div>
      </fieldset>
      <figure>
        <div className="relative aspect-4/5 overflow-hidden bg-obsidian">
          <div aria-hidden={!lifted} className="absolute inset-0">
            {photograph}
          </div>
          <div
            aria-hidden={lifted}
            style={{ "--veil-image": `url("${veil}")` } as React.CSSProperties}
            className="veil-surface absolute inset-0 grid place-items-center transition-[clip-path] duration-1000 ease-settle [clip-path:inset(0_0_0_0)] data-lifted:[clip-path:inset(0_0_100%_0)]"
            data-lifted={lifted || undefined}
          >
            <span className="grid justify-items-center gap-3 type-small">
              <Lock aria-hidden className="size-5" strokeWidth={1.25} />
              {t("covered")}
            </span>
          </div>
        </div>
        <figcaption className="mt-5">
          <span className="type-title block">{t("sampleName")}</span>
          <span className="mt-1 block text-ink-soft">{t("sampleLine")}</span>
          <span className="type-caption mt-3 block text-muted">{t("sampleNote")}</span>
        </figcaption>
      </figure>
      <p role="status" className="sr-only">
        {lifted ? t("photoAlt") : t("covered")}
      </p>
    </div>
  );
}
