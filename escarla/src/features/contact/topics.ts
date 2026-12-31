import type { SupportTopic } from "@/lib/vocabulary";

export const contactTopics = ["access", "report", "intimate", "images", "privacy", "press", "other"] as const;
export type ContactTopic = (typeof contactTopics)[number];

/** Where each kind of message lands in the support queue. */
export const ticketTopic: Record<ContactTopic, SupportTopic> = {
  access: "account",
  report: "safety",
  intimate: "safety",
  images: "safety",
  privacy: "privacy",
  press: "other",
  other: "other",
};
