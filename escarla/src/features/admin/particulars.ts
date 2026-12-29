import type { JsonValue, ReportCategory, StaffRole } from "@/server/db/types.generated";
import { categories, enforcementKinds, intervals, roles } from "./labels";
import { count, money, plural } from "./words";

/** Turns what was recorded with an entry into words. Identifiers are left out: nobody can read them. */

type Detail = Record<string, JsonValue | undefined>;

const plain = (value: JsonValue | undefined): Detail => (value && typeof value === "object" && !Array.isArray(value) ? (value as Detail) : {});
const number = (value: JsonValue | undefined) => (typeof value === "number" ? value : typeof value === "string" && value !== "" && !Number.isNaN(Number(value)) ? Number(value) : null);
const spaced = (value: JsonValue | undefined) => String(value).replaceAll("_", " ");

export function auditDetail(action: string, metadata: JsonValue): string {
  const d = plain(metadata);
  const parts: string[] = [];
  const say = (text: string | false | null | undefined) => {
    if (text) parts.push(text);
  };
  if (action === "pricing.changed") {
    const interval = d.interval === "month" || d.interval === "year" ? intervals[d.interval] : "";
    const currency = String(d.currency ?? "GBP");
    const from = number(d.from);
    say(`${interval ? `${interval}, ` : ""}${from === null ? "" : `from ${money(from, currency)} `}to ${money(number(d.to) ?? 0, currency)}`);
  } else if (action === "retention.changed") {
    say(`From ${plural(number(d.from) ?? 0, "day")} to ${plural(number(d.to) ?? 0, "day")}`);
  } else if (action === "staff.changed") {
    say(typeof d.role === "string" && d.role in roles && roles[d.role as StaffRole].name);
    say(d.active === false && "Access removed");
  } else if (action === "promotion.saved") {
    say(number(d.percent) !== null && `${d.percent}% off`);
    say(d.active === false && "Switched off");
  } else if (action.startsWith("refund.")) {
    say(number(d.amount_minor) !== null && money(number(d.amount_minor)!, String(d.currency ?? "GBP")));
  } else if (action === "photo.opened") {
    say(Array.isArray(d.photos) && plural(d.photos.length, "photograph"));
  } else if (action === "spend.saved") {
    say(`${spaced(d.channel)}, ${money(number(d.amount) ?? 0)}`);
  } else if (action === "retention.run") {
    const total = Object.entries(d).reduce((sum, [key, value]) => (key === "dry_run" ? sum : sum + (number(value) ?? 0)), 0);
    say(d.dry_run === true ? `Preview: ${count(total)} would be deleted` : `${count(total)} deleted`);
  } else {
    say(typeof d.category === "string" && (categories[d.category as ReportCategory] ?? spaced(d.category)));
    say(number(d.days) !== null && `For ${plural(number(d.days)!, "day")}`);
    say(typeof d.action === "string" && (enforcementKinds[d.action as keyof typeof enforcementKinds] ?? spaced(d.action)));
  }
  return parts.join(". ");
}

/** What an automatic check counted or matched. */
export function signalDetail(detail: JsonValue): string {
  const d = plain(detail);
  const parts: string[] = [];
  const likes = number(d.likes);
  const minutes = number(d.minutes);
  const conversations = number(d.conversations);
  const hours = number(d.hours);
  if (likes !== null) parts.push(`${plural(likes, "like")}${minutes === null ? "" : ` in ${plural(minutes, "minute")}`}`);
  if (conversations !== null) parts.push(`${plural(conversations, "conversation")}${hours === null ? "" : ` in ${plural(hours, "hour")}`}`);
  if (typeof d.what === "string") parts.push(`Too many ${spaced(d.what)}`);
  if (typeof d.source === "string") parts.push(`Seen in ${{ message: "a message", profile: "the profile", identity_check: "the identity check", birth_date: "the date of birth given" }[d.source] ?? spaced(d.source)}`);
  if (typeof d.rule === "string") parts.push(`Matched: ${spaced(d.rule)}`);
  if (d.held === true) parts.push("The message was held");
  return parts.join(". ");
}
