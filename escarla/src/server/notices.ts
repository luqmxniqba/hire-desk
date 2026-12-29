import "server-only";
import { defaultLocale, isLocale } from "@/i18n/config";
import { asSystem } from "@/server/db";
import { queueEmail } from "@/server/email";

/**
 * Emails about other members. Each is optional, off or on per kind, and by default says only that
 * something is waiting. Nobody gets a second one of the same kind until they have been back.
 */
const setting = { new_connection: "email_matches", new_message: "email_messages", new_like: "email_likes" } as const;

export async function emailNotice(
  userId: string,
  kind: keyof typeof setting,
  { name, path }: { name?: string; path: string },
): Promise<void> {
  await asSystem(async (tx) => {
    const person = await tx
      .selectFrom("accounts")
      .innerJoin("notification_settings as wants", "wants.user_id", "accounts.id")
      .select(["accounts.locale", "accounts.last_active_at", "wants.discreet", `wants.${setting[kind]} as wanted`])
      .where("accounts.id", "=", userId)
      .where("accounts.status", "in", ["active", "restricted"])
      .executeTakeFirst();
    if (!person?.wanted) return;

    const waiting = await tx
      .selectFrom("email_outbox")
      .select("id")
      .where("user_id", "=", userId)
      .where("template", "=", kind)
      .where("created_at", ">", person.last_active_at ?? new Date(0))
      .executeTakeFirst();
    if (waiting) return;

    const named = !person.discreet && (name || kind === "new_like");
    await queueEmail(tx, {
      template: kind,
      userId,
      locale: isLocale(person.locale) ? person.locale : defaultLocale,
      data: { path, ...(named ? { variant: "named", name: name ?? "" } : {}) },
    });
  });
}
