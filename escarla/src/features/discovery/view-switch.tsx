import { GalleryVertical, LayoutGrid } from "lucide-react";
import { useTranslations } from "next-intl";
import { Coming } from "@/components/ui/coming";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

/** Two ways of looking at the same people. Links, so each can be opened, shared with oneself and undone. */
export function ViewSwitch({ current, hrefs }: { current: "gallery" | "one"; hrefs: Record<"gallery" | "one", string> }) {
  const t = useTranslations("discover.view");
  return (
    <nav aria-label={t("label")} className="flex rounded-sm border border-line-strong">
      {(["gallery", "one"] as const).map((view) => {
        const Icon = view === "gallery" ? LayoutGrid : GalleryVertical;
        return (
          <Link
            key={view}
            href={hrefs[view]}
            aria-current={view === current ? "true" : undefined}
            className={cn(
              "type-small relative flex h-[2.625rem] items-center gap-2 px-3.5 transition-colors",
              view === current ? "bg-ink text-canvas" : "text-ink hover:bg-ink/[0.05]",
            )}
          >
            <Icon aria-hidden className="size-[1.125rem]" strokeWidth={1.5} />
            <span className="sr-only sm:not-sr-only">{t(view)}</span>
            <Coming className="inset-0 bg-ink/15" />
          </Link>
        );
      })}
    </nav>
  );
}
