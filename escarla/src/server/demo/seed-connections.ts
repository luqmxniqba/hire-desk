import "server-only";
import type { Tx } from "@/server/db";
import type { MessageKind, MessageState } from "@/server/db/types.generated";
import { seal } from "@/server/crypto";
import { demoId } from "./ids";
import { people } from "./people";
import { conversations, favourites, heldMessage, likes } from "./scenes";
import { daysAgo, hoursAgo, sceneImage } from "./seed-members";

/** Pictures shared inside the sample conversations. */
const sharedImages: Record<string, string> = { staircase: "stair", terrace: "coast" };

type NotificationRow = {
  user_id: string;
  kind: string;
  actor_id: string | null;
  subject_id: string | null;
  data: string;
  created_at: Date;
  read_at: Date | null;
};

export async function seedConnections(tx: Tx): Promise<void> {
  const notifications: NotificationRow[] = [];
  const tell = (to: string, kind: string, from: string | null, subject: string | null, hours: number, unread: boolean, at = hoursAgo(hours)) =>
    notifications.push({
      user_id: demoId(to),
      kind,
      actor_id: from ? demoId(from) : null,
      subject_id: subject,
      data: "{}",
      created_at: at,
      read_at: unread ? null : hoursAgo(hours * 0.9),
    });

  for (const person of people) tell(person.key, "welcome", null, null, person.joinedDaysAgo * 24, false);

  const threads = [
    ...conversations,
    { between: heldMessage.between, matchedHours: heldMessage.matchedHours, lines: [] },
  ];
  const waiting = likes.map((like) => ({ ...like, at: hoursAgo(like.hours) }));
  const likeRows = threads.flatMap(({ between: [one, other], matchedHours }) => [
    { from_user: demoId(one), to_user: demoId(other), note: null, created_at: hoursAgo(matchedHours + 6), seen_at: hoursAgo(matchedHours) },
    { from_user: demoId(other), to_user: demoId(one), note: null, created_at: hoursAgo(matchedHours), seen_at: hoursAgo(matchedHours) },
  ]);
  await tx
    .insertInto("likes")
    .values([
      ...likeRows,
      ...waiting.map((like) => ({
        from_user: demoId(like.from),
        to_user: demoId(like.to),
        note: like.note ?? null,
        created_at: like.at,
        seen_at: null,
      })),
    ])
    .execute();
  for (const like of waiting) {
    const seesWho = Boolean(people.find((p) => p.key === like.to)?.plan);
    tell(like.to, "like", seesWho ? like.from : null, null, like.hours, like.hours < 48, like.at);
  }
  await tx
    .insertInto("favourites")
    .values(favourites.map(([from, to], index) => ({ user_id: demoId(from), target_id: demoId(to), created_at: daysAgo(index + 1) })))
    .execute();

  const matches = threads.map(({ between, matchedHours }) => {
    const [a, b] = between.map(demoId).sort() as [string, string];
    return { id: demoId(`match:${between.join("+")}`), user_a: a, user_b: b, created_at: hoursAgo(matchedHours) };
  });
  await tx.insertInto("matches").values(matches).execute();
  const conversationId = (between: readonly string[]) => demoId(`conversation:${between.join("+")}`);
  await tx
    .insertInto("conversations")
    .values(
      threads.map(({ between, matchedHours, lines }) => ({
        id: conversationId(between),
        match_id: demoId(`match:${between.join("+")}`),
        created_at: hoursAgo(matchedHours),
        last_message_at: lines.length > 0 ? hoursAgo(lines.at(-1)!.hours) : null,
      })),
    )
    .execute();
  await tx
    .insertInto("conversation_members")
    .values(
      threads.flatMap((thread) => {
        const { between, matchedHours, lines } = thread;
        const unreadBy = "unreadBy" in thread ? thread.unreadBy : undefined;
        const archivedBy = "archivedBy" in thread ? thread.archivedBy : undefined;
        return between.map((key) => {
          // Everything up to the reader's own last message has been read; what followed has not.
          const own = [...lines].reverse().find((line) => line.from === key);
          const read =
            unreadBy === key ? hoursAgo(own?.hours ?? matchedHours) : hoursAgo(lines.at(-1) ? lines.at(-1)!.hours - 0.05 : matchedHours);
          return {
            conversation_id: conversationId(between),
            user_id: demoId(key),
            last_read_at: read,
            opened_at: lines.length > 0 ? hoursAgo(matchedHours - 0.2) : null,
            archived_at: archivedBy === key ? hoursAgo(300) : null,
          };
        });
      }),
    )
    .execute();

  const messages = threads.flatMap(({ between, lines }) =>
    lines.map((line, index) => {
      const conversation = conversationId(between);
      const id = demoId(`message:${between.join("+")}:${index}`);
      return {
        id,
        conversation_id: conversation,
        sender_id: demoId(line.from),
        client_id: demoId(`client:${id}`),
        kind: (line.image ? "image" : "text") as MessageKind,
        body_cipher: line.text ? seal(line.text, "message", conversation) : null,
        state: "delivered" as MessageState,
        caution: line.caution ?? null,
        created_at: hoursAgo(line.hours),
        image: line.image,
      };
    }),
  );
  const heldIn = conversationId(heldMessage.between);
  await tx
    .insertInto("messages")
    .values([
      ...messages.map(({ image: _image, ...row }) => row),
      {
        id: demoId("message:held"),
        conversation_id: heldIn,
        sender_id: demoId(heldMessage.between[0]),
        client_id: demoId("client:held"),
        kind: "text" as MessageKind,
        body_cipher: seal(heldMessage.text, "message", heldIn),
        state: "held" as MessageState,
        caution: "money",
        created_at: hoursAgo(heldMessage.hours),
      },
    ])
    .execute();
  await tx
    .insertInto("message_attachments")
    .values(
      messages.flatMap((message) => {
        if (!message.image) return [];
        const { key, facts } = sceneImage(sharedImages[message.image]!);
        return [
          { message_id: message.id, storage_key: key, width: facts.width, height: facts.height, veil_data: facts.veil },
        ];
      }),
    )
    .execute();

  for (const thread of threads) {
    const { between, matchedHours, lines } = thread;
    const [one, other] = between;
    const subject = conversationId(between);
    const fresh = matchedHours < 24;
    tell(one, "match", other, subject, matchedHours, fresh);
    tell(other, "match", one, subject, matchedHours, fresh);
    const unreadBy = "unreadBy" in thread ? thread.unreadBy : undefined;
    const last = lines.at(-1);
    if (unreadBy && last) tell(unreadBy, "message", last.from, subject, last.hours, true);
  }
  await tx.insertInto("notifications").values(notifications).execute();
}
