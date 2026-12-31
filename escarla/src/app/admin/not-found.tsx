import type { Metadata } from "next";
import { ClosingPage } from "@/components/closing-page";

export const metadata: Metadata = { title: { absolute: "Not found | Escarla" } };

/** What anybody without staff access sees. It says nothing about what is here. */
export default function NotFound() {
  return (
    <ClosingPage
      title="This page isn’t here"
      actions={
        // The member app has its own document, so this is a full page load on purpose.
        // eslint-disable-next-line @next/next/no-html-link-for-pages
        <a href="/" className="inline-flex h-12 items-center rounded-sm bg-accent px-6 text-[0.9375rem] font-medium text-on-accent hover:bg-accent-hover">
          Go to the start
        </a>
      }
    >
      <p>The address may be old, or it may have been typed differently.</p>
    </ClosingPage>
  );
}
