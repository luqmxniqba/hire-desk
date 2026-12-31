"use client";

import { Button } from "./ui/button";

/** Leaves at once for somewhere dull, and takes this page out of the browser's back button. */
export function QuickExit({ children }: { children: string }) {
  return (
    <Button variant="outline" onClick={() => window.location.replace("https://www.bbc.co.uk/weather")}>
      {children}
    </Button>
  );
}
