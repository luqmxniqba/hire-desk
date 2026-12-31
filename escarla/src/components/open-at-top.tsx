"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Opens every page at its top. The router skips that when the top of the new page is in view already,
 * which is the case whenever a short placeholder follows a long page somebody had scrolled down. The
 * browser then holds on to the foot of the page while the content arrives above it, and people land
 * in the middle of it. Going back or forward is left alone: the browser puts people where they were.
 */
export function OpenAtTop() {
  const path = usePathname();
  const shown = useRef(path);
  const returning = useRef<string | null>(null);

  useEffect(() => {
    const note = () => {
      returning.current = window.location.pathname;
    };
    window.addEventListener("popstate", note);
    return () => window.removeEventListener("popstate", note);
  }, []);

  useLayoutEffect(() => {
    if (shown.current === path) return;
    shown.current = path;
    const returned = returning.current === window.location.pathname;
    returning.current = null;
    if (!returned && !window.location.hash) window.scrollTo({ top: 0, behavior: "instant" });
  }, [path]);

  return null;
}
