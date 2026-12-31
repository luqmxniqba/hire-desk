import type { AbstractIntlMessages } from "next-intl";
import { getMessages } from "next-intl/server";

/**
 * The part of the messages a layout's client components need, by dotted path. Everything else is
 * rendered on the server and never downloaded.
 */
export async function clientMessages(...paths: string[]): Promise<AbstractIntlMessages> {
  const all = (await getMessages()) as unknown as AbstractIntlMessages;
  const result: AbstractIntlMessages = {};
  for (const path of paths) {
    const parts = path.split(".");
    let source: AbstractIntlMessages | string | undefined = all;
    let target = result;
    parts.forEach((part, index) => {
      source = typeof source === "object" ? source[part] : undefined;
      if (source === undefined) throw new Error(`No messages at "${path}".`);
      if (index === parts.length - 1) target[part] = source;
      else target = (target[part] ??= {}) as AbstractIntlMessages;
    });
  }
  return result;
}
