import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div>
      <p role="status" className="sr-only">
        Loading
      </p>
      <Skeleton className="h-10 w-56" />
      <Skeleton className="mt-4 h-4 w-full max-w-lg" />
      <div className="mt-12 divide-y divide-line border-y border-line">
        {Array.from({ length: 7 }, (_, index) => (
          <div key={index} className="flex items-center justify-between gap-8 py-5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 grow" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
