import type { Metadata } from "next";
import { TimeAgo } from "@/components/ui/time-ago";
import { PhotoQueue } from "@/features/admin/photo-queue";
import { Member, Nothing, PageTitle } from "@/features/admin/ui";
import { asStaff } from "@/server/db";
import { requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Photographs" };

export default async function PhotographsPage() {
  const viewer = await requireStaff("cases.manage");
  const { photos, twins } = await asStaff(viewer.userId, async (tx) => {
    const waiting = await tx
      .selectFrom("photos as f")
      .leftJoin("profiles as p", "p.user_id", "f.user_id")
      .select(["f.id", "f.user_id", "f.veil_data", "f.alt_text", "f.created_at", "p.display_name"])
      .where("f.status", "=", "pending")
      .where("f.removed_at", "is", null)
      .orderBy("f.created_at")
      .limit(48)
      .execute();
    const signals = await tx.selectFrom("risk_signals").select(["user_id", "detail"]).where("kind", "=", "duplicate_photo").where("status", "=", "open").execute();
    return { photos: waiting, twins: new Map(signals.map((signal) => [String((signal.detail as Record<string, unknown>).photo ?? signal.user_id), signal])) };
  });
  return (
    <>
      <PageTitle title="Photographs">
        Nobody else sees a photograph until it’s approved. Look for one recognisable adult, dressed, with nothing that gives away where they live.
      </PageTitle>
      {photos.length === 0 ? (
        <Nothing>Every photograph has been looked at.</Nothing>
      ) : (
        <PhotoQueue
          photos={photos.map((photo) => ({
            id: photo.id,
            veil: photo.veil_data,
            alt: photo.alt_text,
            who: <Member id={photo.user_id} name={photo.display_name} />,
            waiting: <TimeAgo at={photo.created_at.toISOString()} className="type-small text-muted" />,
            twin: twins.has(photo.id) || twins.has(photo.user_id) ? <p className="type-small mt-1 text-danger">Almost identical to a photograph on another account</p> : null,
          }))}
        />
      )}
    </>
  );
}
