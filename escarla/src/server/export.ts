import "server-only";
import { asSystem } from "@/server/db";
import { unsealOrNull } from "@/server/crypto";
import { noteSubject } from "@/server/notes";
import type { Viewer } from "@/server/viewer";

/**
 * Everything held about one person, as one JSON document (the right of access and the right to
 * data portability). Read as the system because some of it, such as a conversation that has ended,
 * is no longer visible in the application. Every query is limited to this one member.
 *
 * Other people appear only as they did to the member: a display name, and messages the two of
 * them exchanged in a conversation that is still open. Who has liked them is given as a number,
 * because that choice belongs to the people who made it.
 */
export async function exportFor(viewer: Viewer): Promise<object> {
  const id = viewer.userId;
  return asSystem(async (tx) => {
    const account = await tx.selectFrom("accounts").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
    const profile = await tx.selectFrom("profiles").selectAll().where("user_id", "=", id).executeTakeFirst();
    const birth = await tx.selectFrom("member_private").select("birth_date").where("user_id", "=", id).executeTakeFirst();
    const prompts = await tx.selectFrom("profile_prompts").select(["prompt", "answer"]).where("user_id", "=", id).orderBy("position").execute();
    const photographs = await tx
      .selectFrom("photos")
      .select(["position", "alt_text", "audience", "status", "width", "height", "created_at"])
      .where("user_id", "=", id).where("removed_at", "is", null).orderBy("position").execute();
    const without = <T extends { user_id: string }>(row: T | undefined) => {
      if (!row) return null;
      const { user_id: _, ...rest } = row;
      return rest;
    };
    const preferences = without(await tx.selectFrom("dating_preferences").selectAll().where("user_id", "=", id).executeTakeFirst());
    const privacy = without(await tx.selectFrom("privacy_settings").selectAll().where("user_id", "=", id).executeTakeFirst());
    const notifications = without(await tx.selectFrom("notification_settings").selectAll().where("user_id", "=", id).executeTakeFirst());
    const identityChecks = await tx
      .selectFrom("verifications").select(["status", "started_at", "decided_at", "expires_at"]).where("user_id", "=", id).orderBy("started_at").execute();

    const names = new Map<string, string>();
    const people = async (ids: string[]) => {
      const missing = ids.filter((other) => !names.has(other));
      if (missing.length === 0) return;
      for (const row of await tx.selectFrom("profiles").select(["user_id", "display_name"]).where("user_id", "in", missing).execute()) {
        names.set(row.user_id, row.display_name);
      }
    };
    const called = (other: string) => names.get(other) ?? "Somebody who has left";

    const likes = await tx.selectFrom("likes").select(["to_user", "note", "created_at"]).where("from_user", "=", id).orderBy("created_at").execute();
    const received = await tx.selectFrom("likes").select((eb) => eb.fn.countAll<string>().as("count")).where("to_user", "=", id).executeTakeFirstOrThrow();
    const saved = await tx.selectFrom("favourites").select(["target_id", "created_at"]).where("user_id", "=", id).execute();
    const passed = await tx.selectFrom("passes").select(["target_id", "created_at"]).where("user_id", "=", id).execute();
    const blocked = await tx.selectFrom("blocks").select(["blocked_id", "created_at"]).where("blocker_id", "=", id).execute();
    const notes = await tx.selectFrom("private_notes").select(["target_id", "body_cipher", "updated_at"]).where("user_id", "=", id).execute();
    const matches = await tx
      .selectFrom("matches as m").leftJoin("conversations as c", "c.match_id", "m.id")
      .select(["m.user_a", "m.user_b", "m.status", "m.created_at", "m.ended_at", "c.id as conversation"])
      .where((eb) => eb.or([eb("m.user_a", "=", id), eb("m.user_b", "=", id)]))
      .orderBy("m.created_at").execute();
    await people([
      ...likes.map((row) => row.to_user), ...saved.map((row) => row.target_id), ...passed.map((row) => row.target_id),
      ...blocked.map((row) => row.blocked_id), ...notes.map((row) => row.target_id),
      ...matches.map((row) => (row.user_a === id ? row.user_b : row.user_a)),
    ]);

    const connections = [];
    for (const match of matches) {
      const other = match.user_a === id ? match.user_b : match.user_a;
      const messages = match.conversation
        ? await tx
            .selectFrom("messages").select(["sender_id", "kind", "body_cipher", "created_at", "state"])
            .where("conversation_id", "=", match.conversation)
            .where("state", "!=", "removed")
            // A held message was never delivered, so only the person who wrote it knows about it.
            .where((eb) => eb.or([eb("sender_id", "=", id), eb.and([eb("state", "=", "delivered"), eb.val(match.status === "active")])]))
            .orderBy("created_at").execute()
        : [];
      connections.push({
        with: called(other),
        connected_at: match.created_at,
        ended_at: match.ended_at,
        messages: messages.map((message) => ({
          from: message.sender_id === id ? "you" : called(other),
          sent_at: message.created_at,
          ...(message.kind === "image" ? { picture: true } : { text: message.body_cipher ? unsealOrNull(message.body_cipher, "message", match.conversation!) : null }),
        })),
      });
    }

    const subscriptions = await tx
      .selectFrom("subscriptions")
      .select(["plan_slug", "status", "started_at", "current_period_start", "current_period_end", "immediate_access_consent_at", "cancelled_at", "ended_at"])
      .where("user_id", "=", id).orderBy("started_at").execute();
    const payments = await tx
      .selectFrom("payments")
      .select(["invoice_number", "plan_slug", "billing_interval", "currency", "amount_minor", "refunded_minor", "status", "period_start", "period_end", "created_at"])
      .where("user_id", "=", id).orderBy("created_at").execute();
    const refunds = await tx
      .selectFrom("refund_requests").select(["kind", "amount_minor", "reason", "status", "created_at", "decided_at", "decision_note"])
      .where("user_id", "=", id).orderBy("created_at").execute();
    const tickets = await tx.selectFrom("support_tickets").select(["id", "reference", "topic", "subject", "status", "created_at"]).where("user_id", "=", id).orderBy("created_at").execute();
    const ticketMessages = tickets.length
      ? await tx.selectFrom("support_messages").select(["ticket_id", "author_kind", "body", "created_at"]).where("ticket_id", "in", tickets.map((row) => row.id)).orderBy("created_at").execute()
      : [];
    const reports = await tx.selectFrom("reports").select(["category", "details", "status", "created_at"]).where("reporter_id", "=", id).orderBy("created_at").execute();
    const decisions = await tx
      .selectFrom("enforcement_actions").select(["kind", "category", "member_message", "starts_at", "ends_at", "revoked_at"]).where("user_id", "=", id).orderBy("created_at").execute();
    const appeals = await tx.selectFrom("appeals").select(["statement", "status", "created_at", "decided_at", "decision_note"]).where("user_id", "=", id).orderBy("created_at").execute();
    const consents = await tx.selectFrom("consents").select(["document", "version", "granted", "recorded_at"]).where("user_id", "=", id).orderBy("recorded_at").execute();
    const activity = await tx.selectFrom("account_activity").select(["kind", "device", "occurred_at"]).where("user_id", "=", id).orderBy("occurred_at").execute();

    await tx.insertInto("data_requests").values({ user_id: id, kind: "export" }).execute();
    return {
      format: "escarla-export-1",
      created_at: new Date().toISOString(),
      account: {
        email: viewer.email, status: account.status, language: account.locale, currency: account.currency.trim(), country: account.country.trim(),
        joined_at: account.created_at, last_active_at: account.last_active_at, birth_date: birth?.birth_date ?? null,
      },
      profile: profile
        ? {
            name: profile.display_name, gender: profile.gender, gender_detail: profile.gender_detail, pronouns: profile.pronouns, area: profile.area_id,
            headline: profile.headline, introduction: profile.introduction, occupation: profile.occupation, intentions: profile.intentions,
            pace: profile.pace, interests: profile.interests, languages: profile.languages, lifestyle: profile.lifestyle,
            who_sees_each_part: profile.field_audience, prompts,
          }
        : null,
      photographs, preferences, privacy, notifications, identity_checks: identityChecks,
      likes: {
        sent: likes.map((row) => ({ to: called(row.to_user), note: row.note, sent_at: row.created_at })),
        received: Number(received.count),
      },
      saved: saved.map((row) => ({ name: called(row.target_id), saved_at: row.created_at })),
      not_for_me: passed.map((row) => ({ name: called(row.target_id), passed_at: row.created_at })),
      blocked: blocked.map((row) => ({ name: called(row.blocked_id), blocked_at: row.created_at })),
      private_notes: notes.map((row) => ({ about: called(row.target_id), note: unsealOrNull(row.body_cipher, "note", noteSubject(id, row.target_id)), updated_at: row.updated_at })),
      connections,
      membership: subscriptions, payments, refund_requests: refunds,
      support: tickets.map(({ id: ticket, ...row }) => ({ ...row, messages: ticketMessages.filter((message) => message.ticket_id === ticket).map(({ ticket_id: _, ...message }) => message) })),
      reports_you_made: reports, decisions_about_you: decisions, appeals, consents, account_activity: activity,
    };
  });
}
