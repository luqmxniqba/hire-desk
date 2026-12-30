import "server-only";
import { defaultLocale, isLocale } from "@/i18n/config";
import { afterCommit, asSystem } from "@/server/db";
import type { AccountStatus } from "@/server/db/types.generated";
import { queueEmail } from "@/server/email";
import type { EmailData, EmailTemplate } from "@/server/email/templates";
import { publish, userTopic } from "@/server/realtime";

/**
 * Writes to a member about something staff decided. The app's own notice is added by the database.
 * What to say can depend on how their account stands.
 */
export async function tell(userId: string, template: EmailTemplate, about: EmailData | ((status: AccountStatus) => EmailData)): Promise<void> {
  await asSystem(async (tx) => {
    const account = await tx.selectFrom("accounts").select(["locale", "status"]).where("id", "=", userId).executeTakeFirst();
    if (!account) return;
    const data = typeof about === "function" ? about(account.status) : about;
    const inside = ["active", "restricted"].includes(account.status);
    await queueEmail(tx, {
      template,
      userId,
      locale: isLocale(account.locale) ? account.locale : defaultLocale,
      // Somebody whose account is suspended reaches Support by another door.
      data: { ...data, path: data.path?.startsWith("/support") && !inside ? `/account${data.path}` : data.path },
    });
    afterCommit(() => publish({ topic: userTopic(userId), event: "notification", payload: {} }));
  });
}
