import type { Card } from "./conversations";

export const cautions = ["money", "off_platform", "link", "investment"] as const;
export type Caution = (typeof cautions)[number];

/**
 * veiled  waiting for the other person to open it
 * open    may be looked at now
 * sent    the sender's own, to be opened once by the other person
 * opened  could be opened once, and has been
 */
export type Picture = {
  width: number;
  height: number;
  veil: string;
  once: boolean;
  state: "veiled" | "open" | "sent" | "opened";
};

export type Message = {
  id: string;
  /** The sending device's own number for it, returned only to the sender. */
  client: string | null;
  mine: boolean;
  kind: "text" | "image" | "system";
  text: string;
  at: string;
  state: "delivered" | "held" | "removed";
  caution: Caution | null;
  picture: Picture | null;
};

export type Page = {
  messages: Message[];
  older: boolean;
  /** When the other person last read it, if both people share that. */
  readAt: string | null;
  /** Whether they have ever written back. Until then there is a limit of five. */
  replied: boolean;
};

export type Thread = Page & { id: string; person: Card; connectedAt: string; archived: boolean };

export type Openers = { source: "model" | "rules"; ideas: string[] };

export const helloLimit = 5;
