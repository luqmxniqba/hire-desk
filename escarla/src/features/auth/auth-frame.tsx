import type { ReactNode } from "react";
import { Monogram } from "@/components/brand/monogram";
import { Wordmark } from "@/components/brand/wordmark";
import { Photograph, type ArtworkName } from "@/components/site/photograph";
import { Link } from "@/i18n/navigation";

/** A photograph on one side and one quiet task on the other. Phones get only the task. */
export function AuthFrame({ image, children }: { image: ArtworkName; children: ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div data-tone="ink" className="relative hidden overflow-hidden bg-canvas lg:block">
        <Photograph name={image} alt="" fill priority sizes="46vw" className="object-cover" />
        <Monogram className="absolute start-10 bottom-10 h-10 w-auto text-ivory" />
      </div>
      <div className="flex min-w-0 flex-col">
        <header className="page-gutter flex h-20 items-center lg:h-28">
          <Link href="/" className="-ms-1 inline-flex h-11 items-center px-1">
            <Wordmark small className="h-[1.05rem] w-auto" title="Escarla" />
          </Link>
        </header>
        <main id="content" tabIndex={-1} className="page-gutter grid grow content-center pt-6 pb-20 outline-none">
          <div className="mx-auto w-full max-w-[27rem]">{children}</div>
        </main>
      </div>
    </div>
  );
}
