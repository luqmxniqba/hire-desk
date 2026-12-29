/** What every server action returns. Messages arrive already translated. */
export type ActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; code: string; detail?: string; error: string; fields?: Record<string, string> };
