import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { isLocale } from "@/i18n/config";
import { verifySigned } from "@/server/crypto";
import { asSystem } from "@/server/db";
import { renderEmail, type EmailData, type EmailTemplate } from "@/server/email/templates";
import { isDemo } from "@/server/env";
import { getViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Mailbox" };

/** Messages for whoever is using this browser: signed in, or halfway through registering. */
async function readMailbox() {
  const viewer = await getViewer();
  const pending = verifySigned((await cookies()).get("escarla_pending")?.value, "pending-code");
  return asSystem(async (tx) => {
    const owner =
      viewer?.userId ??
      (pending
        ? (await tx.selectFrom("auth_local.email_codes").select("user_id").where("id", "=", pending).executeTakeFirst())?.user_id
        : undefined);
    if (!owner) return null;
    return tx
      .selectFrom("email_outbox")
      .select(["id", "template", "locale", "payload", "created_at"])
      .where("user_id", "=", owner)
      .orderBy("created_at", "desc")
      .limit(30)
      .execute();
  });
}

export default async function MailboxPage() {
  if (!isDemo()) notFound();
  const rows = await readMailbox();
  const messages = await Promise.all(
    (rows ?? []).map(async (row) => ({
      id: row.id,
      at: row.created_at,
      ...(await renderEmail(row.template as EmailTemplate, isLocale(row.locale) ? row.locale : "en", row.payload as EmailData)),
    })),
  );
  return (
    <div className="page-width page-gutter max-w-3xl! py-14 lg:py-20">
      <h1 className="type-display">Mailbox</h1>
      <p className="type-lead mt-5 text-ink-soft">
        {rows === null
          ? "Sign in or start registering, and anything Escarla would have emailed you appears here."
          : "What Escarla would have emailed you. Nothing has left this server."}
      </p>
      {messages.length > 0 ? (
        <ol className="mt-10 border-t border-line">
          {messages.map((message) => (
            <li key={message.id} className="border-b border-line">
              <details className="disclosure group py-5">
                <summary className="flex items-baseline justify-between gap-6">
                  <span className="font-medium">{message.subject}</span>
                  <time dateTime={new Date(message.at).toISOString()} className="type-small shrink-0 text-muted">
                    {new Date(message.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}
                  </time>
                </summary>
                <div className="mt-5 max-w-prose space-y-4 whitespace-pre-line border-s-2 border-line-strong ps-5 text-ink-soft">
                  {message.text}
                </div>
              </details>
            </li>
          ))}
        </ol>
      ) : rows !== null ? (
        <p className="mt-10 border-t border-line pt-6 text-muted">Nothing yet.</p>
      ) : null}
      <p className="mt-10">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/demo" className="underline decoration-ornament underline-offset-4">
          Back to the demonstration tools
        </a>
      </p>
    </div>
  );
}
