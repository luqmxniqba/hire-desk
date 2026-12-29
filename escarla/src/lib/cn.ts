import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach the merger about our own type scale so "type-small type-caption" resolves to the last one.
const merge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ type: ["hero", "display", "heading", "title", "lead", "small", "caption"] }],
    },
  },
});

export const cn = (...values: ClassValue[]) => merge(clsx(values));
