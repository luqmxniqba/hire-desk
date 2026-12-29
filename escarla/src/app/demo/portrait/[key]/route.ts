import { personas } from "@/features/demo/personas";
import { isDemo } from "@/server/env";
import { readImage } from "@/server/media/process";

/** Portraits for the persona switcher, which is used before anyone has signed in. */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }): Promise<Response> {
  const { key } = await params;
  const bytes =
    isDemo() && personas.some((person) => person.key === key) ? await readImage(`demo/people/${key}/1`, "m") : null;
  if (!bytes) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=3600" } });
}
