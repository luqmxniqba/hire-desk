import "server-only";
import { after } from "next/server";
import { defaultLocale, isLocale, type Locale } from "@/i18n/config";
import { afterCommit, asSystem, call, sql, type Tx } from "@/server/db";
import { env, isDemo } from "@/server/env";
import { renderEmail, type EmailData, type EmailTemplate } from "./templates";

/**
 * Email goes through an outbox: the row is written in the same transaction as the event it
 * describes, then delivered after commit and retried by the scheduled job. With no email service
 * nothing leaves the server. The demonstration shows those rows in its mailbox; live mode allows it
 * only on somebody's own machine, where they are printed instead.
 */

const maximumAttempts = 5;

export type QueuedEmail = {
  template: EmailTemplate;
  /** Null for a visitor without an account, who has to be reached through "to". */
  userId: string | null;
  locale: Locale;
  /** Only when the message must not go to the account's own address, such as a change of address. */
  to?: string;
  data?: EmailData;
};

export async function queueEmail(tx: Tx, email: QueuedEmail & { code?: string }): Promise<void> {
  const payload = { ...email.data, ...(email.code ? { code: email.code } : {}), ...(email.to ? { to: email.to } : {}) };
  const { id } = await tx
    .insertInto("email_outbox")
    .values({
      // Someone still confirming their address has sign-in details but no account to refer to yet.
      user_id: email.userId ? sql<string | null>`(select id from app.accounts where id = ${email.userId}::uuid)` : null,
      template: email.template,
      locale: email.locale,
      payload: JSON.stringify(payload),
      status: env().email ? "queued" : "simulated",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (env().email) afterCommit(() => after(() => deliverEmail(id)));
  else if (!isDemo()) {
    const { subject } = await renderEmail(email.template, email.locale, payload);
    afterCommit(() => console.warn(`[email] not sent, no service here: ${email.to ?? "to the account's address"}, "${subject}"`));
  }
}

export async function deliverEmail(id: string): Promise<boolean> {
  const service = env().email;
  if (!service) return false;
  const { row, address } = await asSystem(async (tx) => {
    const found = await tx.selectFrom("email_outbox").selectAll().where("id", "=", id).executeTakeFirst();
    const own = found?.user_id ? await call<string | null>(tx, sql`app.account_email(${found.user_id}::uuid)`) : null;
    return { row: found, address: own };
  });
  if (!row || row.status !== "queued") return false;
  const data = row.payload as EmailData & { to?: string };
  const to = data.to ?? address;
  if (!to) return false;

  let sent = false;
  try {
    const message = await renderEmail(
      row.template as EmailTemplate,
      isLocale(row.locale) ? row.locale : defaultLocale,
      data,
    );
    const response = await fetch(service.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${service.apiKey}`,
        "content-type": "application/json",
        // The outbox id makes a retried request harmless.
        "idempotency-key": row.id,
      },
      body: JSON.stringify({ from: service.from, to, subject: message.subject, html: message.html, text: message.text }),
      signal: AbortSignal.timeout(10_000),
    });
    sent = response.ok;
    if (!sent) console.error("[email] refused", row.template, response.status);
  } catch (error) {
    console.error("[email] failed", row.template, error instanceof Error ? error.message : error);
  }

  const attempts = row.attempts + 1;
  const over = sent || attempts >= maximumAttempts;
  await asSystem((tx) =>
    tx
      .updateTable("email_outbox")
      .set({
        attempts,
        status: sent ? "sent" : over ? "failed" : "queued",
        sent_at: sent ? new Date() : null,
        // Codes and addresses are of no use once there is nothing left to send, so they are not kept.
        ...(over ? { payload: "{}" } : {}),
      })
      .where("id", "=", id)
      .execute(),
  );
  return sent;
}

/** Called by the scheduled job for anything the first attempt did not deliver. */
export async function deliverQueued(limit = 50): Promise<number> {
  if (!env().email) return 0;
  const rows = await asSystem((tx) =>
    tx.selectFrom("email_outbox").select("id").where("status", "=", "queued").orderBy("created_at").limit(limit).execute(),
  );
  let delivered = 0;
  for (const { id } of rows) if (await deliverEmail(id)) delivered += 1;
  return delivered;
}
