/**
 * Members type straight quotation marks; the display typeface deserves curly ones. Used only when
 * showing text, so what a member wrote is stored exactly as they wrote it.
 */
export function typeset(text: string): string {
  return text
    .replace(/(?<=\p{L})'(?=\p{L})/gu, "’")
    .replace(/(^|[\s(\[—–-])'(?=\p{L})/gu, "$1‘")
    .replace(/'/g, "’")
    .replace(/(^|[\s(\[—–-])"(?=\S)/g, "$1“")
    .replace(/"/g, "”");
}
