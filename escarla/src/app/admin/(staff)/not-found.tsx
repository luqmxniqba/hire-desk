import Link from "next/link";
import { buttonStyles } from "@/components/ui/button";

/** Also what a colleague sees when their role doesn't reach a page. */
export default function NotFound() {
  return (
    <div className="max-w-xl py-16">
      <h1 className="type-title">This page isn’t here</h1>
      <p className="mt-4 text-muted">The record may have been deleted, or your role may not include it. The owner can change what your role can see.</p>
      <Link href="/admin" className={`${buttonStyles({ variant: "outline" })} mt-8`}>
        Back to today
      </Link>
    </div>
  );
}
