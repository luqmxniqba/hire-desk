/**
 * What the sign-in service needs to know about whoever is asking. Shared with src/proxy.ts, which
 * must stay free of server-only imports.
 *
 * Every request to the service comes from our own server. Unless it is told otherwise it would see
 * one address for the whole membership, share one set of rate limits between everybody, and list
 * every device under the server's name.
 */

type Incoming = Pick<Headers, "get">;

export const visitorAddress = (headers: Incoming): string | null =>
  headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

/** The address is honoured only with the secret key, and only once forwarding is switched on: see docs/DEPLOYMENT.md. */
export function visitorHeaders(headers: Incoming): Record<string, string> {
  const address = visitorAddress(headers);
  const device = headers.get("user-agent");
  return { ...(address ? { "sb-forwarded-for": address } : {}), ...(device ? { "user-agent": device.slice(0, 300) } : {}) };
}
