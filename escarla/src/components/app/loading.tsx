import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";

/** Shapes that match what is coming, so that nothing jumps when it arrives. */

function Status() {
  const t = useTranslations("common");
  return <p role="status" className="sr-only">{t("loading")}</p>;
}
const page = "page-width page-gutter w-full pt-8 pb-20 lg:pt-14 lg:pb-32";
const times = (count: number) => Array.from({ length: count }, (_, index) => index);

export function LoadingGrid() {
  return (
    <div className={page}>
      <Status />
      <Skeleton className="mb-10 h-11 w-52 lg:mb-14" />
      <div className="grid grid-cols-2 gap-x-3 gap-y-9 sm:gap-x-5 lg:grid-cols-3 lg:gap-x-8 lg:gap-y-16 xl:grid-cols-4">
        {times(8).map((index) => (
          <div key={index}>
            <Skeleton className="aspect-[4/5] w-full" />
            <Skeleton className="mt-4 h-5 w-2/3" />
            <Skeleton className="mt-2 h-4 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function LoadingRows({ narrow = false, rows = 6, padded = true, faces = false }: { narrow?: boolean; rows?: number; padded?: boolean; faces?: boolean }) {
  const list = (
    <div className={cn(narrow && "mx-auto max-w-2xl")}>
      <Status />
      <Skeleton className="mb-10 h-11 w-60" />
      <div className="divide-y divide-line border-y border-line">
        {times(rows).map((index) => (
          <div key={index} className="flex items-center gap-4 py-5">
            {faces ? <Skeleton className="size-12 shrink-0 rounded-full" /> : null}
            <div className="grow">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="mt-2.5 h-4 w-2/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
  return padded ? <div className={page}>{list}</div> : list;
}

export function LoadingProfile() {
  return (
    <div className="page-width w-full lg:page-gutter lg:grid lg:grid-cols-2 lg:gap-16 lg:pt-14">
      <Status />
      <Skeleton className="aspect-[4/5] w-full rounded-none lg:rounded-sm" />
      <div className="page-gutter pt-8 lg:px-0">
        <Skeleton className="h-12 w-1/2" />
        <Skeleton className="mt-4 h-5 w-2/3" />
        <Skeleton className="mt-10 h-4 w-full" />
        <Skeleton className="mt-3 h-4 w-11/12" />
        <Skeleton className="mt-3 h-4 w-3/4" />
      </div>
    </div>
  );
}

export function LoadingConversation() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-immersive="">
      <Status />
      <div className="flex h-16 items-center gap-3 border-b border-line px-4">
        <Skeleton className="size-10 rounded-full" />
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="flex flex-1 flex-col justify-end gap-3 px-4 pb-24">
        {[60, 42, 70, 36, 55].map((width, index) => (
          <Skeleton key={index} className={cn("h-11 rounded-xl", index % 2 ? "self-end" : "self-start", ["w-2/5", "w-1/3", "w-1/2", "w-1/4", "w-2/5"][index % 5], width > 65 && "h-16")} />
        ))}
      </div>
    </div>
  );
}
