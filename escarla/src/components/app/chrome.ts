"use client";

import { useSearchParams } from "next/navigation";
import { usePathname } from "@/i18n/navigation";

/**
 * How much of the frame a page wants around it.
 * "none"   the immersive view: nothing but the page
 * "detail" on a phone, a page one level down that brings its own header and its own way back
 * "full"   everything
 */
export type Chrome = "none" | "detail" | "full";

const details = [/^\/messages\/.+/, /^\/members\/.+/, /^\/settings\/.+/, /^\/profile\/.+/, /^\/support\/.+/];

export function useChrome(): Chrome {
  const pathname = usePathname();
  const view = useSearchParams().get("view");
  if (pathname === "/discover" && view === "one") return "none";
  return details.some((pattern) => pattern.test(pathname)) ? "detail" : "full";
}

/** The bottom bar gives way where a page has its own controls along the bottom edge. */
export function useBottomBar(): boolean {
  const pathname = usePathname();
  const chrome = useChrome();
  return chrome !== "none" && !/^\/(messages|members)\/.+/.test(pathname);
}
