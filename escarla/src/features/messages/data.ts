import "server-only";
import type { Locale } from "@/i18n/config";
import { unsealOrNull } from "@/server/crypto";
import { asMember, call, sql, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import type { Viewer } from "@/server/viewer";
import { toCard, type CardRecord } from "./conversations";
import { cautions, type Caution, type Message, type Page, type Picture, type Thread } from "./types";

const pageSize = 40;
/** A picture to be opened once stays readable this much longer than promised, for slow connections. */
export const onceGrace = 5_000;

type Row = {
  id: string;
  client_id: string;
  sender_id: string | null;
  kind: Message["kind"];
  body_cipher: string | null;
  state: Message["state"];
  caution: string | null;
  created_at: Date | string;
  width: number | null;
  height: number | null;
  veil_data: string | null;
  view_once: boolean | null;
  revealed_at: Date | string | null;
  expires_at: Date | string | null;
};

function pictureOf(row: Row, mine: boolean): Picture | null {
  if (row.width === null || row.height === null) return null;
  const once = Boolean(row.view_once);
  const over = row.expires_at !== null && new Date(row.expires_at).getTime() < Date.now();
  let state: Picture["state"];
  if (mine) state = !once ? "open" : row.revealed_at ? "opened" : "sent";
  else state = !row.revealed_at ? "veiled" : once ? (over ? "opened" : "veiled") : "open";
  return { width: row.width, height: row.height, veil: row.veil_data ?? "", once, state };
}

function toMessage(row: Row, conversation: string, me: string): Message {
  const mine = row.sender_id === me;
  const gone = row.state === "removed";
  return {
    id: row.id,
    client: mine ? row.client_id : null,
    mine,
    kind: row.kind,
    text: gone || row.kind === "image" ? "" : (unsealOrNull(row.body_cipher, "message", conversation) ?? ""),
    at: new Date(row.created_at).toISOString(),
    state: row.state,
    caution: !mine && cautions.includes(row.caution as Caution) ? (row.caution as Caution) : null,
    picture: gone ? null : pictureOf(row, mine),
  };
}

const selectMessages = (tx: Tx, conversation: string) =>
  tx
    .selectFrom("messages as m")
    .leftJoin("message_attachments as a", "a.message_id", "m.id")
    .select([
      "m.id", "m.client_id", "m.sender_id", "m.kind", "m.body_cipher", "m.state", "m.caution", "m.created_at",
      "a.width", "a.height", "a.veil_data", "a.view_once", "a.revealed_at", "a.expires_at",
    ])
    .where("m.conversation_id", "=", conversation);

export const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);

/** The newest page, or the page before a moment. Row security decides whether there is anything to read. */
async function readPage(tx: Tx, viewer: Viewer, conversation: string, before?: Date): Promise<Page> {
  let query = selectMessages(tx, conversation);
  if (before) query = query.where("m.created_at", "<", before);
  const rows: Row[] = await query.orderBy("m.created_at", "desc").limit(pageSize + 1).execute();
  const readAt = await call<Date | string | null>(tx, sql`app.other_read_at(${conversation}::uuid)`);
  const answer = await tx
    .selectFrom("messages")
    .select("id")
    .where("conversation_id", "=", conversation)
    .where("sender_id", "!=", viewer.userId)
    .limit(1)
    .executeTakeFirst();
  return {
    messages: rows.slice(0, pageSize).reverse().map((row) => toMessage(row, conversation, viewer.userId)),
    older: rows.length > pageSize,
    readAt: readAt ? new Date(readAt).toISOString() : null,
    replied: answer !== undefined,
  };
}

export async function readMessages(viewer: Viewer, conversation: string, before?: Date): Promise<Page> {
  if (!isUuid(conversation)) throw new DomainError("not_found");
  return asMember(viewer.userId, async (tx) => {
    const open = await tx.selectFrom("conversations").select("id").where("id", "=", conversation).executeTakeFirst();
    if (!open) throw new DomainError("conversation_closed");
    return readPage(tx, viewer, conversation, before);
  });
}

/** One message as its reader sees it, straight after it was sent. */
export async function readMessage(tx: Tx, viewer: Viewer, conversation: string, id: string): Promise<Message> {
  const row: Row = await selectMessages(tx, conversation).where("m.id", "=", id).executeTakeFirstOrThrow();
  return toMessage(row, conversation, viewer.userId);
}

/** Null for a conversation that is over, was never theirs, or is with someone who can no longer be seen. */
export async function readThread(viewer: Viewer, locale: Locale, id: string): Promise<Thread | null> {
  if (!isUuid(id)) return null;
  const found = await asMember(viewer.userId, async (tx) => {
    const open = await tx
      .selectFrom("conversations as c")
      .innerJoin("matches as m", "m.id", "c.match_id")
      .innerJoin("conversation_members as mine", "mine.conversation_id", "c.id")
      .select(["m.created_at", "mine.archived_at"])
      .where("c.id", "=", id)
      .executeTakeFirst();
    if (!open) return null;
    const card = await call<CardRecord | null>(tx, sql`app.member_card(app.other_member(${id}::uuid))`);
    return card ? { open, card, page: await readPage(tx, viewer, id) } : null;
  });
  if (!found) return null;
  return {
    id,
    person: await toCard(found.card, locale),
    connectedAt: new Date(found.open.created_at).toISOString(),
    archived: found.open.archived_at !== null,
    ...found.page,
  };
}
