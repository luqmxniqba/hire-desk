import "server-only";
import { cache } from "react";
import type { PhotoView } from "@/components/ui/member-photo";
import type { Locale } from "@/i18n/config";
import type { LocationPrecision } from "@/lib/vocabulary";
import { placeName } from "@/server/areas";
import { unsealOrNull } from "@/server/crypto";
import { asMember, rowsOf, sql } from "@/server/db";
import type { MessageKind } from "@/server/db/types.generated";
import type { Viewer } from "@/server/viewer";

/** What app.member_card() returns: a member as small as they get. */
export type CardRecord = {
  public_id: string;
  display_name: string;
  age: number;
  area_id: string;
  location_precision: LocationPrecision;
  headline: string;
  verified: boolean;
  is_demo: boolean;
  recently_active: boolean;
  photo: PhotoView | null;
};

/** A member in a list. Built without the internal id the record carries. */
export type Card = {
  id: string;
  name: string;
  age: number;
  place: string;
  headline: string;
  verified: boolean;
  active: boolean;
  isDemo: boolean;
  photo: PhotoView | null;
};

export async function toCard(record: CardRecord, locale: Locale): Promise<Card> {
  return {
    id: record.public_id,
    name: record.display_name,
    age: record.age,
    place: await placeName(locale, record.area_id, record.location_precision),
    headline: record.headline,
    verified: record.verified,
    active: record.recently_active,
    isDemo: record.is_demo,
    photo: record.photo,
  };
}

export type Conversation = {
  id: string;
  person: Card;
  matchedAt: Date;
  /** Null until the member first opens it, which is how "new connections" are told apart. */
  openedAt: Date | null;
  archived: boolean;
  unread: number;
  last: { kind: MessageKind; mine: boolean; text: string; at: Date } | null;
};

type ConversationRow = {
  conversation_id: string;
  member: CardRecord | null;
  matched_at: Date | string;
  opened_at: Date | string | null;
  archived: boolean;
  unread: number;
  last_message_id: string | null;
  last_kind: MessageKind | null;
  last_cipher: string | null;
  last_mine: boolean | null;
  last_at: Date | string | null;
};

/**
 * Everyone this member is connected to, most recent first, with the last thing said. Somebody who
 * has paused their account drops out of the list and comes back when they do.
 */
export const conversations = cache(async (viewer: Viewer, locale: Locale): Promise<Conversation[]> => {
  const rows = await asMember(viewer.userId, (tx) => rowsOf<ConversationRow>(tx, sql`app.my_connections()`));
  const list = await Promise.all(
    rows.map(async (row): Promise<Conversation | null> => {
      if (!row.member) return null;
      const text = row.last_kind === "text" ? (unsealOrNull(row.last_cipher, "message", row.conversation_id) ?? "") : "";
      return {
        id: row.conversation_id,
        person: await toCard(row.member, locale),
        matchedAt: new Date(row.matched_at),
        openedAt: row.opened_at ? new Date(row.opened_at) : null,
        archived: row.archived,
        unread: row.unread,
        last: row.last_at
          ? { kind: row.last_kind!, mine: Boolean(row.last_mine), text: text.replace(/\s+/g, " ").slice(0, 160), at: new Date(row.last_at) }
          : null,
      };
    }),
  );
  return list.filter((entry) => entry !== null);
});
