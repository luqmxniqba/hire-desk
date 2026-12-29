import type { Formats } from "next-intl";

export const formats = {
  dateTime: {
    day: { day: "numeric", month: "long", year: "numeric" },
    short: { day: "numeric", month: "short" },
    time: { hour: "2-digit", minute: "2-digit" },
    month: { month: "long", year: "numeric" },
    moment: { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" },
  },
} satisfies Formats;
