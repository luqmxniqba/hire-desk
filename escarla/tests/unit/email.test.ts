import { describe, expect, it } from "vitest";
import { locales } from "@/i18n/config";
import { emailTemplates, renderEmail, type EmailTemplate } from "@/server/email/templates";

const values = {
  code: "482913",
  name: "Theo",
  reference: "EH-1042",
  reply: "Thank you for writing.",
  plan: "Premium",
  amount: "£39.99",
  renewal: "£39.99",
  interval: "month",
  date: "14 January 2027",
  cooling_off: "12 January 2027",
  offer: "yes",
  full_price: "£53.32",
  full_price_from: "14 April 2027",
  reconsider: "yes",
  note: "You were charged twice.",
  path: "/home",
  hours: 1,
  by: "1 Jan 2027, 09:30",
};
/** Every wording the application asks for. A template with no base text must always be given one. */
const variants: Partial<Record<EmailTemplate, (string | undefined)[]>> = {
  security_change: ["password", "email", "two_step_on", "two_step_off"],
  new_connection: [undefined, "named"],
  new_message: [undefined, "named"],
  new_like: [undefined, "named"],
  verification_result: ["verified", "limited", "asked", "failed"],
  membership_reminder: ["month", "year", "promotion"],
  membership_started: [undefined, "waiting", "later"],
  membership_renewed: [undefined, "year", "failed", "changed"],
  membership_cancelled: [undefined, "refunded", "ended"],
  refund_update: ["received", "approved", "declined"],
  report_removed: [undefined, "outside"],
  staff_emergency: [undefined, "again", "reply", "removal"],
};

describe("emails", () => {
  for (const locale of locales) {
    for (const template of emailTemplates) {
      for (const variant of variants[template] ?? [undefined]) {
        it(`${locale} ${template}${variant ? ` (${variant})` : ""} is complete`, async () => {
          const { subject, html, text } = await renderEmail(template, locale, { ...values, variant });
          for (const part of [subject, html, text]) {
            expect(part).not.toMatch(/\{\w+/);
            expect(part).not.toContain(`${template}.`);
          }
          expect(subject.length).toBeLessThan(80);
        });
      }
    }
  }

  it("keeps names and messages out of discreet notifications", async () => {
    for (const template of ["new_connection", "new_message", "new_like"] as const) {
      const { subject, html, text } = await renderEmail(template, "en", { name: "Theo", path: "/home" });
      expect(`${subject} ${html} ${text}`).not.toContain("Theo");
    }
  });

  it("escapes what people type", async () => {
    const { html } = await renderEmail("contact_reply", "en", { reference: "EH-1", reply: "<img src=x onerror=alert(1)>", path: "/contact" });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });

  it("never mentions dating in a subject line", async () => {
    for (const template of emailTemplates) {
      for (const variant of variants[template] ?? [undefined]) {
        const { subject } = await renderEmail(template, "en", { ...values, variant });
        expect(subject).not.toMatch(/dating|match|romance|love/i);
      }
    }
  });
});
