import { isSameOrigin, readPicture, refusal, requestLocale } from "@/server/api";
import { DomainError } from "@/server/errors";
import { addPhoto } from "@/server/photos";
import { enforceLimit } from "@/server/rate-limit";
import { demandViewer } from "@/server/viewer";

/** Receives one image as the request body. Browsers shrink pictures before sending them. */
export async function POST(request: Request): Promise<Response> {
  const locale = requestLocale(request);
  try {
    if (!isSameOrigin(request)) throw new DomainError("not_permitted");
    const viewer = await demandViewer({ allow: ["onboarding"] });
    await enforceLimit("photo:upload", viewer.userId);
    return Response.json({ ok: true, photo: await addPhoto(viewer, await readPicture(request)) }, { status: 201 });
  } catch (error) {
    return refusal(error, locale);
  }
}
