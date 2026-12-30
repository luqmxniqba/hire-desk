import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { TimeAgo } from "@/components/ui/time-ago";
import { homeRegion, regions } from "@/i18n/config";
import { regionalFormat } from "@/i18n/format";
import { Link, redirect } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import type { ReportCategory } from "@/lib/vocabulary";
import { asMember, rowsOf, sql } from "@/server/db";
import type { Viewer } from "@/server/viewer";
import { AskForm } from "./ask-form";
import { PastPeople } from "./past-people";
import { ReplyForm } from "./reply-form";
import { ReportForm } from "./report-form";

function Section({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <section className="border-t border-line-strong pt-6">
      <h2 className="type-title">{title}</h2>
      {body ? <p className="type-small mt-1.5 text-muted">{body}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

type Report = { reference: string; category: ReportCategory; closed: boolean; created_at: string; conversation: string | null };

/** Ask, follow what was asked, and report. `base` differs because suspended members reach it by another door. */
export async function SupportOverview({ viewer, base }: { viewer: Viewer; base: string }) {
  const t = await getTranslations("support");
  const c = await getTranslations("vocabulary.reportCategory");
  const format = regionalFormat(await getLocale());
  const { tickets, reports, past } = await asMember(viewer.userId, async (tx) => ({
    tickets: await tx.selectFrom("support_tickets").select(["id", "reference", "subject", "status", "updated_at"]).orderBy("updated_at", "desc").limit(50).execute(),
    reports: await rowsOf<Report>(tx, sql`app.my_reports()`),
    past: await rowsOf<{ public_id: string; display_name: string; ended_at: string }>(tx, sql`app.my_past_connections()`),
  }));
  return (
    <div className="grid gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <section>
        <h2 className="type-heading mb-7">{t("ask.title")}</h2>
        <AskForm base={base} emergency={regions[homeRegion].emergencyNumber} />
        <p className="mt-8">
          <Link href="/help" className="underline decoration-ink/30 underline-offset-4 hover:decoration-ink">{t("answers.all")}</Link>
        </p>
      </section>
      <div className="grid content-start gap-12">
        <Section title={t("requests.title")}>
          {tickets.length === 0 ? (
            <p className="text-muted">{t("requests.none")}</p>
          ) : (
            <ul className="divide-y divide-line border-b border-line">
              {tickets.map((ticket) => (
                <li key={ticket.id}>
                  <Link href={`${base}/${ticket.id}`} className="group block py-4">
                    <span className="flex items-baseline justify-between gap-4">
                      <span className="truncate font-medium underline-offset-4 group-hover:underline">{ticket.subject}</span>
                      <TimeAgo at={new Date(ticket.updated_at).toISOString()} className="type-caption shrink-0 text-muted" />
                    </span>
                    <span className={cn("type-small", ticket.status === "waiting_on_member" ? "text-accent" : "text-muted")}>
                      {t(`requests.status.${ticket.status}`)} · {ticket.reference}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
        {reports.length > 0 ? (
          <Section title={t("reports.title")} body={t("reports.body")}>
            <ul className="divide-y divide-line border-y border-line">
              {reports.map((report) => (
                <li key={`${report.reference} ${report.created_at}`}>
                  <Link href={report.conversation ? `${base}/${report.conversation}` : `${base}/report/${report.reference}`} className="group flex items-baseline justify-between gap-4 py-3.5">
                    <span>
                      <span className="underline-offset-4 group-hover:underline">
                        {t("reports.item", { category: c(report.category), date: format.dateTime(new Date(report.created_at), "short") })}
                      </span>
                      <span className="type-small block text-muted">{report.reference}</span>
                    </span>
                    <span className="type-small shrink-0 text-muted">{t(report.closed ? "reports.closed" : "reports.open")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {past.length > 0 ? (
          <Section title={t("past.title")} body={t("past.body")}>
            <PastPeople people={past.map((row) => ({ id: row.public_id, name: row.display_name, ended: new Date(row.ended_at).toISOString() }))} />
          </Section>
        ) : null}
      </div>
    </div>
  );
}

/** One question and everything said about it. */
export async function SupportThread({ viewer, id }: { viewer: Viewer; id: string }) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTranslations("support");
  const found = await asMember(viewer.userId, async (tx) => {
    const ticket = await tx.selectFrom("support_tickets").select(["id", "reference", "subject", "status"]).where("id", "=", id).executeTakeFirst();
    if (!ticket) return null;
    // Opening the question is reading the reply.
    await tx.updateTable("notifications").set({ read_at: new Date() }).where("kind", "=", "support").where("subject_id", "=", id).where("read_at", "is", null).execute();
    const report = (await rowsOf<Report>(tx, sql`app.my_reports()`)).find(({ conversation }) => conversation === id);
    return { ticket, report, messages: await tx.selectFrom("support_messages").select(["id", "author_kind", "body", "created_at"]).where("ticket_id", "=", id).orderBy("id").execute() };
  });
  if (!found) notFound();
  const { ticket, report, messages } = found;
  return (
    <>
      <p className="type-small -mt-6 mb-9 text-muted lg:-mt-9">
        {t("requests.reference", { reference: ticket.reference })} · {report ? t(report.closed ? "reports.closed" : "reports.open") : t(`requests.status.${ticket.status}`)}
      </p>
      <ol className="grid gap-8">
        {messages.map((message) => {
          const mine = message.author_kind === "member";
          return (
            <li key={message.id} className={cn("border-s-2 ps-5", mine ? "border-line" : "border-ornament")}>
              <p className="type-small flex gap-3 text-muted">
                <span className="font-medium text-ink">{mine ? t("ticket.you") : t("ticket.team")}</span>
                <TimeAgo at={new Date(message.created_at).toISOString()} />
              </p>
              <p className="mt-1.5 max-w-prose whitespace-pre-line">{message.body}</p>
            </li>
          );
        })}
      </ol>
      <ReplyForm ticket={ticket.id} note={report?.closed ? t("reports.againBody") : !report && ticket.status === "resolved" ? t("ticket.closed") : undefined} />
    </>
  );
}

/** A report nobody has written about yet: add to it, or ask us to look again once it's closed. */
export async function ReportThread({ viewer, reference, base }: { viewer: Viewer; reference: string; base: string }) {
  const report = await ownReport(viewer, reference);
  if (!report) notFound();
  const t = await getTranslations("support");
  const c = await getTranslations("vocabulary.reportCategory");
  const format = regionalFormat(await getLocale());
  if (report.conversation) redirect({ href: `${base}/${report.conversation}`, locale: await getLocale() });
  return (
    <>
      <p className="type-small -mt-6 mb-9 text-muted lg:-mt-9">
        {t("reports.item", { category: c(report.category), date: format.dateTime(new Date(report.created_at), "day") })} · {t(report.closed ? "reports.closed" : "reports.open")}
      </p>
      <h2 className="type-title">{t(report.closed ? "reports.again" : "reports.add")}</h2>
      <p className="mt-2 max-w-prose text-muted">{t(report.closed ? "reports.againBody" : "reports.addBody")}</p>
      <ReportForm report={report.reference} base={base} emergency={regions[homeRegion].emergencyNumber} />
    </>
  );
}

async function ownReport(viewer: Viewer, reference: string) {
  if (!/^EC-\d+$/.test(reference)) return undefined;
  return (await asMember(viewer.userId, (tx) => rowsOf<Report>(tx, sql`app.my_reports()`))).find((report) => report.reference === reference);
}

export async function ticketTitle(viewer: Viewer, id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const ticket = await asMember(viewer.userId, (tx) => tx.selectFrom("support_tickets").select("subject").where("id", "=", id).executeTakeFirst());
  return ticket?.subject ?? null;
}
