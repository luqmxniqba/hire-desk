export const ticketTopics = ["account", "membership", "verification", "safety", "privacy", "other"] as const;
export type TicketTopic = (typeof ticketTopics)[number];
