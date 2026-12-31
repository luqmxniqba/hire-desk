import "server-only";
import { cache } from "react";
import type { Locale } from "@/i18n/config";
import type { PhotoView } from "@/components/ui/member-photo";
import { asMember, rowsOf, sql } from "@/server/db";
import type { Viewer } from "@/server/viewer";
import { toCard, type Card, type CardRecord } from "@/features/messages/conversations";

export type Admirer = {
  person: { id: string; name: string; age: number; photo: PhotoView | null };
  note: string | null;
  at: Date;
};

/**
 * People who like this member. Without a membership that reveals them, the database gives only a
 * number and the veils of their photographs: names never reach this server's memory, let alone the page.
 */
export const admirers = cache(async (viewer: Viewer) => {
  type Row = {
    public_id: string | null; display_name: string | null; age: number | null; note: string | null; liked_at: Date | string;
    photo_id: string | null; photo_veil: string | null; photo_alt: string | null; photo_access: PhotoView["access"]; revealed: boolean;
  };
  const rows = await asMember(viewer.userId, (tx) => rowsOf<Row>(tx, sql`app.incoming_likes()`));
  const people: Admirer[] = [];
  for (const row of rows) {
    if (!row.revealed || !row.public_id) continue;
    people.push({
      person: {
        id: row.public_id,
        name: row.display_name!,
        age: row.age!,
        photo: row.photo_id
          ? { id: row.photo_id, veil: row.photo_veil ?? "", alt: row.photo_alt ?? "", access: row.photo_access }
          : null,
      },
      note: row.note,
      at: new Date(row.liked_at),
    });
  }
  return { count: rows.length, people, veils: rows.map((row) => row.photo_veil ?? "").slice(0, 6) };
});

async function list(viewer: Viewer, locale: Locale, source: ReturnType<typeof sql>, at: string): Promise<{ person: Card; at: Date }[]> {
  const rows = await asMember(viewer.userId, (tx) =>
    rowsOf<{ member: CardRecord | null } & Record<string, Date | string>>(tx, source),
  );
  const found = await Promise.all(
    rows.map(async (row) => (row.member ? { person: await toCard(row.member as CardRecord, locale), at: new Date(row[at]!) } : null)),
  );
  return found.filter((entry) => entry !== null);
}

export const savedPeople = (viewer: Viewer, locale: Locale) => list(viewer, locale, sql`app.my_favourites()`, "added_at");
export const likedPeople = (viewer: Viewer, locale: Locale) => list(viewer, locale, sql`app.my_sent_likes()`, "liked_at");
