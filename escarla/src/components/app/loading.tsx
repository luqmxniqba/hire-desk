import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";

/*
 * What stands in for a page while it is on its way. Each one borrows the layout of the page it
 * stands for, so that nothing jumps when the real one arrives. Change the two together.
 */

function Status() {
  const t = useTranslations("common");
  return <p role="status" className="sr-only">{t("loading")}</p>;
}

/** A line of writing. It takes the height of its type, so give it the class the real words have. */
function Line({ className, width }: { className?: string; width: string }) {
  return (
    <div className={cn("flex h-[1lh] items-center", className)}>
      <Skeleton className={cn("h-[0.72em] max-w-full", width)} />
    </div>
  );
}

const page = "page-width page-gutter w-full pt-8 pb-20 lg:pt-14 lg:pb-32";
const cardName = "font-display text-[1.25rem] leading-tight sm:text-[1.5rem]";
const times = (count: number) => Array.from({ length: count }, (_, index) => index);

export function LoadingHome() {
  return (
    <div className={page}>
      <Status />
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <Line className="type-display" width="w-[6.4em]" />
        <Line className="min-h-11 lg:pb-2" width="w-44" />
      </div>
      <Line className="type-title mt-10 mb-5 lg:mt-16 lg:mb-7" width="w-44" />
      <div className="-mx-5 flex gap-4 overflow-hidden px-5 sm:mx-0 sm:grid sm:grid-cols-3 sm:items-end sm:gap-x-6 sm:px-0 lg:grid-cols-[4fr_3fr_3fr] lg:gap-x-12">
        {times(3).map((index) => (
          <div key={index} className="w-[78vw] shrink-0 sm:w-auto">
            <Skeleton className="aspect-[4/5] rounded-none" />
            <Line className="type-title mt-3.5" width="w-1/2" />
            <Line className="type-small mt-1" width="w-2/5" />
            <Line className="type-small mt-2.5" width="w-4/5" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function LoadingDiscover() {
  const words = "font-display text-[1.5rem] leading-[1.3] sm:text-[1.75rem]";
  return (
    <div className={page}>
      <Status />
      <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 lg:mb-14">
        <div>
          <Line className="type-display" width="w-[4em]" />
          <Line className="mt-1.5" width="w-28" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="h-11 w-[5.875rem] sm:w-60" />
          <Skeleton className="h-11 w-[5.75rem]" />
        </div>
      </div>
      <div className="sm:grid sm:grid-cols-2 sm:gap-x-10 lg:grid-cols-12 lg:gap-x-14">
        <Skeleton className="aspect-[4/5] rounded-none lg:col-span-7" />
        <div className="mt-3.5 sm:mt-0 sm:self-end sm:pb-2 lg:sticky lg:bottom-10 lg:col-span-5">
          <Line className="type-display" width="w-[4em]" />
          <Line className="type-small mt-1" width="w-32" />
          <Line className={cn(words, "mt-6")} width="w-64" />
          <Line className={words} width="w-72" />
          <Line className="type-small mt-6" width="w-80" />
          <Line className="type-small" width="w-52" />
        </div>
      </div>
      <div className="mt-10 grid grid-cols-2 gap-x-4 sm:mt-14 sm:gap-x-8 lg:hidden">
        {times(2).map((index) => (
          <div key={index}>
            <Skeleton className="aspect-[4/5] rounded-none" />
            <Line className={cn(cardName, "mt-3.5")} width="w-2/3" />
            <Line className="type-small mt-0.5" width="w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function LoadingConnections() {
  return (
    <div className={page}>
      <Status />
      <Line className="type-display" width="w-[5em]" />
      <div className="mt-6 flex h-[3.0625rem] items-center gap-7 border-b border-line lg:mt-9 lg:gap-10">
        {["w-20", "w-16", "w-12", "w-20"].map((width, index) => <Skeleton key={index} className={cn("h-3", width)} />)}
      </div>
      <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-8 lg:mt-14 lg:grid-cols-4 lg:gap-x-10 lg:gap-y-16">
        {times(4).map((index) => (
          <div key={index}>
            <Skeleton className="aspect-[4/5] rounded-none" />
            <Line className={cn(cardName, "mt-3")} width="w-2/3" />
            <Line className="type-small mt-0.5" width="w-1/2" />
            <Line className="type-small mt-1" width="w-3/4" />
            <Skeleton className="mt-3 h-10 sm:w-36" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Somebody's profile. Its colours are theirs to choose, so this one stays on paper. */
export function LoadingProfile() {
  return (
    <div className="flex grow flex-col">
      <Status />
      <div className="lg:grid lg:min-h-[min(100svh-5.0625rem-var(--banner),58rem)] lg:grid-cols-12">
        <Skeleton className="aspect-[4/5] rounded-none max-lg:max-h-[max(18rem,100svh-17rem)] md:max-lg:aspect-[8/7] lg:col-span-7 lg:aspect-auto lg:h-full" />
        <div className="page-gutter flex flex-col pt-7 pb-10 lg:col-span-5 lg:justify-end lg:px-14 lg:pt-20 lg:pb-16 xl:px-20">
          <Line className="type-hero mt-4 lg:mt-16" width="w-[4em]" />
          <Line className="mt-3 lg:mt-5" width="w-24" />
          <Line className="mt-1" width="w-40" />
          <Line className="mt-7 font-display text-[1.5rem] leading-[1.3] lg:mt-9 lg:text-[1.875rem]" width="w-64" />
          <Line className="font-display text-[1.5rem] leading-[1.3] lg:text-[1.875rem]" width="w-72" />
          <Line className="type-small mt-6" width="w-32" />
          <Skeleton className="mt-9 hidden h-14 w-40 lg:block" />
        </div>
      </div>
    </div>
  );
}

/** The member's own profile: a portrait, and what each part of it says. */
export function LoadingSelf() {
  return (
    <div className={cn(page, "grid gap-12 lg:grid-cols-12 lg:content-start lg:gap-16")}>
      <Status />
      <div className="flex items-end gap-6 lg:col-span-4 lg:block">
        <Skeleton className="aspect-[4/5] w-32 shrink-0 rounded-none sm:w-44 lg:w-full" />
        <div className="grow lg:mt-6">
          <Line className="type-heading lg:type-display" width="w-[3em]" />
          <Line className="type-small mt-1.5" width="w-28" />
          <Skeleton className="mt-4 h-10 w-40 lg:mt-5" />
        </div>
      </div>
      <div className="lg:col-span-7 lg:col-start-6">
        <Line width="w-44" />
        <Skeleton className="mt-3 mb-9 h-0.5" />
        <div className="divide-y divide-line border-y border-line">
          {times(9).map((index) => (
            <div key={index} className="flex min-h-18 flex-col justify-center py-3.5 sm:grid sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-center sm:gap-6">
              <Line width="w-28" />
              <Line width="w-3/5" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Rows({ rows = 6, faces = false, tall = false }: { rows?: number; faces?: boolean; tall?: boolean }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {times(rows).map((index) => (
        <div key={index} className={cn("flex items-center gap-4 py-4", tall && "min-h-20")}>
          {faces ? <Skeleton className="size-13 shrink-0 rounded-full" /> : null}
          <div className="grow">
            <Line className={cn(tall && "type-title")} width="w-1/3" />
            <Line className={cn(tall ? "mt-0.5" : "type-small")} width="w-3/5" />
            {tall ? <Line className="sm:hidden" width="w-1/4" /> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

export function LoadingNotifications() {
  return (
    <div className={page}>
      <div className="mx-auto max-w-2xl">
        <Status />
        <Line className="type-display mb-7 min-h-11 items-end pb-1 lg:mb-10" width="w-[6em]" />
        <Rows faces rows={8} />
      </div>
    </div>
  );
}

export function LoadingSettings() {
  return (
    <div className="page-gutter mx-auto w-full max-w-4xl pt-8 pb-16 lg:pt-16 lg:pb-28">
      <Status />
      <Line className="type-display mb-8 lg:mb-12" width="w-[4em]" />
      <Rows tall rows={7} />
    </div>
  );
}

/** A page one level down. The layout around it supplies the margins. */
export function LoadingSection() {
  return (
    <div>
      <Status />
      <div className="mb-2 h-11 lg:mb-4" />
      <Line className="type-display mb-8 lg:mb-12" width="w-[4em]" />
      <Rows />
    </div>
  );
}

export function LoadingPlaces() {
  return (
    <div className={page}>
      <Status />
      <Line className="type-display" width="w-[6em]" />
      <Line className="type-lead mt-4" width="w-[28em]" />
      <Line className="type-lead" width="w-[24em]" />
      <Line className="type-lead sm:hidden" width="w-1/2" />
      <Line className="type-small mt-10 mb-4 lg:mt-12" width="w-24" />
      <div className="flex gap-5 overflow-hidden">
        {times(4).map((index) => (
          <div key={index} className="grid w-18 shrink-0 justify-items-center gap-2">
            <Skeleton className="size-17 rounded-full" />
            <Line className="type-small" width="w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function LoadingConversation() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-immersive="">
      <Status />
      <div className="flex items-center gap-1 border-b border-line px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 lg:px-8 lg:py-3.5">
        <div className="size-11 shrink-0 lg:hidden" />
        <div className="flex items-center gap-3.5 py-1">
          <Skeleton className="size-11 rounded-full" />
          <div>
            <Line className="font-display text-[1.3125rem] leading-tight" width="w-20" />
            <Line className="type-caption" width="w-14" />
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden px-4 lg:px-8">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end gap-3 pt-8 pb-5">
          {["h-11 w-2/5", "h-11 w-1/3 self-end", "h-17 w-1/2", "h-11 w-1/4 self-end", "h-11 w-2/5"].map((shape, index) => (
            <Skeleton key={index} className={cn("rounded-lg", shape)} />
          ))}
        </div>
      </div>
      <div className="border-t border-line px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-8 lg:pb-5">
        <Skeleton className="mx-auto h-11 max-w-3xl rounded-lg" />
      </div>
    </div>
  );
}
