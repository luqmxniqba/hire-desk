/**
 * Two things browsers only offer over https and on localhost. Without a substitute, nobody could write a
 * message while trying the demonstration on a phone, at the plain address of the computer it runs on.
 */

/** A random identifier, the same kind crypto.randomUUID() makes. */
export function newId(): string {
  if ("randomUUID" in crypto) return crypto.randomUUID();
  const bytes = (crypto as Crypto).getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** Puts text on the clipboard, and says whether that worked. */
export async function copyText(text: string): Promise<boolean> {
  if ("clipboard" in navigator) return navigator.clipboard.writeText(text).then(() => true, () => false);
  // The old way: select it somewhere out of sight, and copy what's selected.
  const holder = document.createElement("span");
  holder.textContent = text;
  holder.style.cssText = "position: fixed; top: 0; opacity: 0; white-space: pre; -webkit-user-select: all; user-select: all";
  document.body.append(holder);
  const selection = getSelection();
  try {
    selection?.selectAllChildren(holder);
    return document.execCommand("copy");
  } finally {
    selection?.removeAllRanges();
    holder.remove();
  }
}
