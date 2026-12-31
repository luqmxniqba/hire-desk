import "server-only";
import { seal, unsealOrNull } from "@/server/crypto";

/**
 * Addresses for pictures a member of staff has just opened. Each works only for the person who
 * opened it and only for a few minutes, so there is no way to look at one without an entry in the
 * audit log saying who, when and why.
 */
const lifetime = 5 * 60_000;

export const staffMediaUrl = (staffId: string, storageKey: string) =>
  `/admin/media/${encodeURIComponent(seal(JSON.stringify({ key: storageKey, until: Date.now() + lifetime }), "photo-url", staffId))}`;

export function openedKey(staffId: string, token: string): string | null {
  const opened = unsealOrNull(token, "photo-url", staffId);
  if (!opened) return null;
  const { key, until } = JSON.parse(opened) as { key: string; until: number };
  return until > Date.now() ? key : null;
}
