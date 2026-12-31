import "server-only";
import { getTranslations } from "next-intl/server";
import { defaultLocale, isLocale, type Locale } from "@/i18n/config";
import { DomainError, fromDatabase } from "@/server/errors";

/** For the few requests that cannot be server actions: uploads, downloads and event streams. */

/** The interface language of the page that made the request. These routes have no locale in their path. */
export function requestLocale(request: Request): Locale {
  const locale = request.headers.get("x-escarla-locale");
  return isLocale(locale) ? locale : defaultLocale;
}

/** Cookies are SameSite=Lax already. This refuses anything another site could still send. */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return URL.canParse(origin) && new URL(origin).host === host;
}

const statusFor = (error: DomainError): number => {
  if (error.key === "signed_out") return 401;
  if (error.key === "not_found") return 404;
  if (error.key === "too_many_attempts") return 429;
  return error.key === "not_permitted" || error.key === "account_restricted" ? 403 : 422;
};

export async function refusal(caught: unknown, locale: Locale): Promise<Response> {
  const error = fromDatabase(caught);
  const t = await getTranslations({ locale, namespace: "errors" });
  if (error instanceof DomainError) {
    const minutes = Math.max(1, Math.ceil(Number(error.detail) / 60) || 1);
    return Response.json({ ok: false, code: error.key, error: t(error.key, { minutes }) }, { status: statusFor(error) });
  }
  const reference = crypto.randomUUID().slice(0, 8);
  console.error(`[api] fault ${reference}`, error);
  return Response.json({ ok: false, code: "unexpected", detail: reference, error: t("unexpected") }, { status: 500 });
}

const maximumPicture = 10 * 1024 * 1024;

/** One picture as the request body. Stops reading at the limit, whatever the Content-Length header claimed. */
export async function readPicture(request: Request): Promise<Buffer> {
  if (Number(request.headers.get("content-length") ?? 0) > maximumPicture) throw new DomainError("photo_size");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  if (!reader) throw new DomainError("photo_unreadable");
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maximumPicture) {
      await reader.cancel();
      throw new DomainError("photo_size");
    }
    chunks.push(value);
  }
  if (size === 0) throw new DomainError("photo_unreadable");
  return Buffer.concat(chunks);
}
