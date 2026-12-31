import type { NextRequest } from "next/server";
import { asSystem, call, sql } from "@/server/db";
import { isImageSize, readImage } from "@/server/media/process";
import { getViewer } from "@/server/viewer";

const missing = () => new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });

/**
 * A member's photograph, for somebody allowed to see it. A veiled photograph and one that does not
 * exist get the same answer. Staff see photographs through the administration route instead, where
 * each view is recorded.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const size = request.nextUrl.searchParams.get("size") ?? "m";
  if (!/^[0-9a-f-]{36}$/.test(id) || !isImageSize(size)) return missing();
  const viewer = await getViewer();
  if (!viewer) return missing();

  const key = await asSystem(async (tx) => {
    const access = await call<string | null>(tx, sql`app.photo_access(${viewer.userId}::uuid, ${id}::uuid)`);
    if (access !== "clear") return null;
    const photo = await tx.selectFrom("photos").select("storage_key").where("id", "=", id).executeTakeFirst();
    return photo?.storage_key ?? null;
  });
  if (!key) return missing();

  const etag = `"${id}-${size}"`;
  const headers = {
    // Kept briefly by this browser and by nothing in between, so blocking somebody takes effect.
    "cache-control": "private, max-age=300, must-revalidate",
    vary: "Cookie",
    etag,
  };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  const bytes = await readImage(key, size);
  if (!bytes) return missing();
  return new Response(new Uint8Array(bytes), {
    headers: { ...headers, "content-type": "image/webp", "content-disposition": "inline", "x-content-type-options": "nosniff" },
  });
}
