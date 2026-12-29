import { readImage } from "@/server/media/process";
import { canStaff, owesSecondStep } from "@/server/staff";
import { openedKey } from "@/server/staff-media";
import { getViewer } from "@/server/viewer";

const missing = () => new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });

/** A picture the signed-in member of staff opened, with a reason, in the last few minutes. */
export async function GET(_request: Request, { params }: RouteContext<"/admin/media/[token]">): Promise<Response> {
  const viewer = await getViewer();
  if (!viewer || !canStaff(viewer, "cases.manage") || owesSecondStep(viewer)) return missing();
  const { token } = await params;
  const key = openedKey(viewer.userId, decodeURIComponent(token));
  const bytes = key ? await readImage(key, "m") : null;
  if (!bytes) return missing();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "image/webp",
      "content-disposition": "inline",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
