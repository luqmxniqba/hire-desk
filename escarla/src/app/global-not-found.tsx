import type { Metadata } from "next";
import Link from "next/link";
import { ClosingPage } from "@/components/closing-page";
import { Document } from "@/components/document";
import { privateMetadata } from "@/lib/seo";

export const metadata: Metadata = { ...privateMetadata, title: "Not found | Escarla" };

/** For addresses outside every section of the site, where no language has been chosen. */
export default function GlobalNotFound() {
  return (
    <Document lang="en">
      <ClosingPage
        title="This page isn’t here"
        actions={
          <Link href="/" className="inline-flex h-12 items-center rounded-sm bg-accent px-6 text-[0.9375rem] font-medium text-on-accent hover:bg-accent-hover">
            Go to the start
          </Link>
        }
      >
        <p>The address may be old, or it may have been typed differently.</p>
        <p lang="es" className="type-small mt-4 text-muted">
          Esta página no está aquí. Puede que la dirección sea antigua.
        </p>
      </ClosingPage>
    </Document>
  );
}
