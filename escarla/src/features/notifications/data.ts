import "server-only";
import type { PhotoView } from "@/components/ui/member-photo";
import type { CardRecord } from "@/features/messages/conversations";
import { asMember, rowsOf, sql } from "@/server/db";
import type { Viewer } from "@/server/viewer";

/** Every sentence a notification can be; the words are under app.notifications.kinds. */
export type NoticeKind =
  | "match" | "message" | "like" | "like_named" | "verified" | "unverified" | "check_asked" | "membership" | "hidden"
  | "refund_approved" | "refund_declined" | "safety" | "reopened" | "reviewed" | "removed" | "appeal" | "photo" | "support" | "welcome";

export type Notice = {
  id: string;
  kind: NoticeKind;
  name: string;
  photo: PhotoView | null;
  href: string | null;
  at: string;
  read: boolean;
};

type Row = {
  id: string;
  kind: string;
  subject_id: string | null;
  data: Record<string, unknown>;
  created_at: Date | string;
  read_at: Date | string | null;
  member: CardRecord | null;
};

/** Which sentence, and where it leads. Null when the person concerned is no longer there to be named. */
function read(row: Row): { kind: NoticeKind; href: string | null } | null {
  const { data, subject_id: subject, member } = row;
  switch (row.kind) {
    case "match":
    case "message":
      return member && subject ? { kind: row.kind, href: `/messages/${subject}` } : null;
    case "like":
      return { kind: member ? "like_named" : "like", href: "/connections?list=likes" };
    case "verification":
      if (data.asked) return { kind: "check_asked", href: "/welcome/verify" };
      return data.approved ? { kind: "verified", href: "/discover" } : { kind: "unverified", href: "/welcome/verify" };
    case "membership":
      if (data.hidden) return { kind: "hidden", href: "/settings/privacy" };
      if (data.refund) return { kind: data.refund === "approved" ? "refund_approved" : "refund_declined", href: "/settings/membership" };
      return { kind: "membership", href: "/settings/membership" };
    case "safety":
      if (data.outcome === "reviewed") return { kind: "reviewed", href: "/support" };
      if (data.outcome === "removed") return { kind: "removed", href: "/support" };
      if (data.hold === "ended") return { kind: "reopened", href: "/home" };
      return { kind: data.appeal ? "appeal" : "safety", href: "/account/status" };
    case "photo":
      return { kind: "photo", href: "/profile/edit/photographs" };
    case "support":
      return { kind: "support", href: subject ? `/support/${subject}` : "/support" };
    case "welcome":
      return { kind: "welcome", href: "/help/how-escarla-works" };
    default:
      return null;
  }
}

export async function notices(viewer: Viewer): Promise<Notice[]> {
  const rows = await asMember(viewer.userId, (tx) => rowsOf<Row>(tx, sql`app.my_notifications(80)`));
  return rows.flatMap((row) => {
    const meaning = read(row);
    if (!meaning) return [];
    return [{
      id: row.id,
      ...meaning,
      name: row.member?.display_name ?? "",
      photo: row.member?.photo ?? null,
      at: new Date(row.created_at).toISOString(),
      read: row.read_at !== null,
    }];
  });
}
