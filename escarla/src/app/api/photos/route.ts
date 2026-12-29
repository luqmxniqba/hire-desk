import { isSameOrigin, refusal, requestLocale } from "@/server/api";
import { DomainError } from "@/server/errors";
import { addPhoto } from "@/server/photos";
import { enforceLimit } from "@/server/rate-limit";
import { demandViewer } from "@/server/viewer";

const maximumBytes = 10 * 1024 * 1024;

/** Receives one image as the request body. Browsers shrink pictures before sending them. */
export async function POST(request: Request): Promise<Response> {
  const locale = requestLocale(request);
  try {
    if (!isSameOrigin(request)) throw new DomainError("not_permitted");
    const viewer = await demandViewer({ allow: ["onboarding"] });
    await enforceLimit("photo:upload", viewer.userId);
    if (Number(request.headers.get("content-length") ?? 0) > maximumBytes) throw new DomainError("photo_size");
    return Response.json({ ok: true, photo: await addPhoto(viewer, await readBody(request)) }, { status: 201 });
  } catch (error) {
    return refusal(error, locale);
  }
}

/** Stops reading at the limit, whatever the Content-Length header claimed. */
async function readBody(request: Request): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  if (!reader) throw new DomainError("photo_unreadable");
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maximumBytes) {
      await reader.cancel();
      throw new DomainError("photo_size");
    }
    chunks.push(value);
  }
  if (size === 0) throw new DomainError("photo_unreadable");
  return Buffer.concat(chunks);
}
