import "server-only";
import { createTranslator } from "next-intl";
import { localeDetails, type Locale } from "@/i18n/config";
import { withLocale } from "@/i18n/paths";
import { env } from "@/server/env";
import english from "../../../messages/en/email.json";
import spanish from "../../../messages/es/email.json";

/**
 * Transactional email. Discreet by design: no subject line names a member, quotes a message or
 * says "dating". Commercial notices keep to one purpose each, because the subscription rules
 * require reminders and cancellation notices to stand on their own.
 */

export const emailTemplates = [
  "confirm_email",
  "already_registered",
  "reset_password",
  "change_email",
  "security_change",
  "new_connection",
  "new_message",
  "new_like",
  "verification_result",
  "safety_decision",
  "account_reopened",
  "appeal_decision",
  "report_removed",
  "support_reply",
  "contact_received",
  "contact_reply",
  "membership_started",
  "membership_reminder",
  "membership_renewed",
  "membership_cancelled",
  "refund_update",
  "deletion_scheduled",
  "staff_emergency",
] as const;
export type EmailTemplate = (typeof emailTemplates)[number];

export type EmailData = {
  code?: string;
  /** Path the button leads to, without the locale prefix. */
  path?: string;
  /** Selects a variant of the wording, such as "approved" or "declined". */
  variant?: string;
  [value: string]: string | number | undefined;
};

export type RenderedEmail = { subject: string; html: string; text: string };

const catalogues = { en: english, es: spanish } as const satisfies Record<Locale, unknown>;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function renderEmail(template: EmailTemplate, locale: Locale, data: EmailData): Promise<RenderedEmail> {
  const t = createTranslator({ locale, messages: catalogues[locale] as typeof english });
  // Template names and variants are data here, so the lookup is by string.
  const read = t as unknown as { (key: string, values?: Record<string, string | number>): string; has(key: string): boolean };
  const values = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as Record<
    string,
    string | number
  >;
  const base = data.variant && read.has(`${template}.${data.variant}.title`) ? `${template}.${data.variant}` : template;

  const subject = read(`${base}.subject`, values);
  const title = read(`${base}.title`, values);
  const paragraphs = read(`${base}.body`, values).split("\n").filter(Boolean);
  const action = data.path && read.has(`${base}.action`) ? read(`${base}.action`, values) : null;
  const link = data.path ? `${env().siteUrl}${withLocale(data.path, locale)}` : null;
  const footer = read("footer", { site: env().siteUrl.replace(/^https?:\/\//, "") });

  const text = [title, ...paragraphs, data.code ?? "", action && link ? `${action}: ${link}` : "", "—", footer]
    .filter(Boolean)
    .join("\n\n");

  const cell = "font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#242424";
  const html = `<!doctype html>
<html lang="${localeDetails[locale].intl}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#F7F3ED"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="font-family:Georgia,'Times New Roman',serif;font-size:22px;color:#101010;padding-bottom:28px;border-bottom:1px solid #DDD5CA">Escarla</td></tr>
<tr><td style="padding:32px 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.2;color:#101010">${escapeHtml(title)}</td></tr>
${paragraphs.map((p) => `<tr><td style="padding:8px 0;${cell}">${escapeHtml(p)}</td></tr>`).join("\n")}
${data.code ? `<tr><td style="padding:24px 0;font-family:Menlo,Consolas,monospace;font-size:32px;letter-spacing:8px;color:#591C2B">${escapeHtml(data.code)}</td></tr>` : ""}
${action && link ? `<tr><td style="padding:24px 0"><a href="${escapeHtml(link)}" style="display:inline-block;background:#591C2B;color:#F7F3ED;text-decoration:none;padding:14px 26px;font-family:Helvetica,Arial,sans-serif;font-size:15px">${escapeHtml(action)}</a></td></tr>` : ""}
<tr><td style="padding-top:32px;border-top:1px solid #DDD5CA;font-family:Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#625A52">${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`;

  return { subject, html, text };
}
