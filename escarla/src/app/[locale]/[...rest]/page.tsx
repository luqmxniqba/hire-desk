import { notFound } from "next/navigation";

/** Any address we don't know, so that the "not found" page appears in the visitor's language. */
export default function UnknownPage() {
  notFound();
}
