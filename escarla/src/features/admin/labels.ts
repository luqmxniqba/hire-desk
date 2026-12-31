import type {
  AccountStatus, AppealStatus, BillingInterval, CaseStatus, EnforcementKind, PaymentStatus, Priority, RefundKind, RefundStatus,
  ReportCategory, SignalKind, StaffRole, SubscriptionStatus, TicketStatus, VerificationStatus,
} from "@/server/db/types.generated";
import type { Currency } from "@/i18n/config";
import type { PhotoRefusal, Plan } from "@/lib/vocabulary";

/** Administration is in English only, and says things the way a reviewer would. */

export const categories: Record<ReportCategory, string> = {
  immediate_danger: "Someone in danger",
  underage: "Possibly under 18",
  coercion_or_trafficking: "Coercion or trafficking",
  intimate_image_abuse: "Intimate image abuse",
  soliciting_payment: "Asking for or offering payment",
  scam_or_fraud: "Scam or fraud",
  unwanted_images: "Unwanted sexual images",
  harassment: "Harassment or threats",
  hate: "Hate or discrimination",
  impersonation: "Impersonation",
  stolen_photographs: "Stolen photographs",
  other: "Something else",
};
export const priorities: Record<Priority, string> = { emergency: "Emergency", urgent: "Urgent", routine: "Routine" };
export const caseStatuses: Record<CaseStatus, string> = { open: "New", in_review: "In review", escalated: "Escalated", closed: "Closed" };
export const accountStatuses: Record<AccountStatus, string> = {
  onboarding: "Registering",
  active: "Active",
  paused: "Paused by member",
  restricted: "Limited",
  suspended: "Suspended",
  banned: "Closed by us",
  deletion_scheduled: "Being deleted",
};
export const verificationStatuses: Record<VerificationStatus, string> = {
  requested: "Asked for",
  started: "Started",
  needs_review: "Needs a person",
  verified: "Verified",
  failed: "Not verified",
  expired: "Expired",
};
export const failures: Record<string, string> = {
  photo_unclear: "The live picture was too unclear to compare",
  photo_mismatch: "The live picture didn’t match the document",
  underage: "The document gives an age under 18",
  manual_review: "Declined by a reviewer",
};
export const signalKinds: Record<SignalKind, string> = {
  payment_solicitation: "Asking for payment",
  duplicate_photo: "Photograph used elsewhere",
  removed_picture: "Picture that was taken down before",
  velocity: "Unusually fast activity",
  copied_messages: "Same message to many people",
  suspicious_link: "Suspicious link",
  off_platform_pressure: "Pressure to move elsewhere",
  possible_minor: "Possibly under 18",
  coercive_language: "Threats or coercion",
  profile_text: "Wording in a profile",
};
export const enforcementKinds: Record<EnforcementKind, string> = {
  warning: "Warning",
  restriction: "Account limited",
  suspension: "Account suspended",
  ban: "Account closed",
  photo_removal: "Photograph removed",
  reinstatement: "Account reinstated",
};
export const appealStatuses: Record<AppealStatus, string> = {
  submitted: "Waiting", in_review: "In review", upheld: "Decision stands", overturned: "Decision reversed",
};
export const ticketStatuses: Record<TicketStatus, string> = { open: "Needs a reply", waiting_on_member: "Answered", resolved: "Resolved" };
export const ticketTopics: Record<string, string> = {
  account: "Account", membership: "Membership", verification: "Identity check", safety: "Safety", privacy: "Privacy and data", other: "Something else",
};
export const subscriptionStatuses: Record<SubscriptionStatus, string> = {
  active: "Active", past_due: "Payment failed", cancelling: "Ending", ended: "Ended",
};
export const paymentStatuses: Record<PaymentStatus, string> = {
  succeeded: "Paid", failed: "Failed", refunded: "Refunded", partially_refunded: "Partly refunded",
};
export const refundKinds: Record<RefundKind, string> = {
  cooling_off: "Within 14 days, a legal right", billing_error: "Something was charged wrongly", goodwill: "Asked as a favour",
};
export const refundStatuses: Record<RefundStatus, string> = { submitted: "Waiting", approved: "Approved", declined: "Declined", paid: "Paid" };
export const planNames: Record<Plan, string> = { standard: "Standard", premium: "Premium", elite: "Elite" };
export const intervals: Record<BillingInterval, string> = { month: "Monthly", year: "Yearly" };
export const currencyNames: Record<Currency, string> = { GBP: "pounds", EUR: "euros" };
export const sources: Record<string, string> = {
  profile: "About the profile", message: "About a message", photo: "About a photograph", support: "Sent through Support",
};
export const languages: Record<string, string> = { en: "English", es: "Spanish" };

export const roles: Record<StaffRole, { name: string; about: string }> = {
  owner: { name: "Owner", about: "Everything, including prices, staff and retention" },
  safety_lead: { name: "Safety lead", about: "Cases, evidence, suspensions and appeals" },
  moderator: { name: "Moderator", about: "Reports, photographs, identity checks and warnings" },
  support: { name: "Support", about: "Tickets, and what a member’s account says" },
  finance: { name: "Finance", about: "Revenue, prices and refunds" },
  analyst: { name: "Analyst", about: "Totals only, and no member details" },
};
export const permissions: Record<string, string> = {
  "members.read": "Look up members",
  "members.contact_reveal": "See an email address and date of birth",
  "members.suspend": "Limit, suspend, close or reinstate accounts",
  "verification.read": "See identity check results",
  "verification.decide": "Decide unclear identity checks",
  "reports.read": "Read reports and cases",
  "cases.manage": "Work on cases, photographs and held messages",
  "evidence.read": "Open reported messages and pictures",
  "appeals.decide": "Decide appeals",
  "risk.read": "See alerts",
  "risk.manage": "Act on alerts",
  "support.read": "Read support requests",
  "support.reply": "Reply to support requests",
  "billing.read": "See memberships and payments",
  "billing.refund": "Decide refunds",
  "pricing.manage": "Change prices and offers",
  "analytics.read": "See totals",
  "audit.read": "Read the audit log",
  "staff.manage": "Manage staff",
  "retention.manage": "Change how long data is kept",
  "system.read": "See system health",
};
export const auditActions: Record<string, string> = {
  "account.erased": "Account erased",
  "appeal.overturned": "Appeal: decision reversed",
  "appeal.submitted": "Appeal received",
  "appeal.upheld": "Appeal: decision stands",
  "case.assign": "Case taken",
  "case.close": "Case closed",
  "case.escalate": "Case escalated",
  "case.named": "Member named in a case",
  "case.note": "Note added to a case",
  "case.reopen": "Case reopened",
  "case.taken_down": "Reported picture or message taken down",
  "case.told_authority": "Reported to the authorities",
  "case.wrote": "Message sent about a report",
  "evidence.opened": "Evidence opened",
  "member.ban": "Account closed",
  "member.contact_revealed": "Contact details seen",
  "member.looked_up": "Member looked up by email",
  "member.photo_removal": "Photograph removed",
  "member.reinstatement": "Account reinstated",
  "member.restriction": "Account limited",
  "member.suspension": "Account suspended",
  "member.warning": "Warning given",
  "message.opened": "Held message opened",
  "message.released": "Held message delivered",
  "message.withheld": "Held message withheld",
  "photo.approved": "Photograph approved",
  "photo.opened": "Photographs opened",
  "photo.rejected": "Photograph declined",
  "photo.taken_down": "Photograph taken down",
  "pricing.changed": "Price changed",
  "promotion.saved": "Offer saved",
  "refund.approved": "Refund approved",
  "refund.declined": "Refund declined",
  "report.submitted": "Report received",
  "retention.changed": "Retention changed",
  "retention.run": "Retention run",
  "signal.actioned": "Alert acted on",
  "signal.dismissed": "Alert dismissed",
  "signal.open": "Alert reopened",
  "spend.saved": "Marketing spending saved",
  "staff.changed": "Staff access changed",
  "staff.first_owner": "First owner set",
  "support.passed_on": "Support request passed to the safety team",
  "support.replied": "Support reply sent",
  "verification.approved": "Identity confirmed",
  "verification.declined": "Identity check declined",
  "verification.requested": "Identity check asked for",
};
export const jobs: Record<string, { name: string; about: string; every: string }> = {
  emergencies: { name: "Emergencies", about: "Tells the team again about an emergency nobody has taken, or a picture that has to come down within a day", every: "10 minutes" },
  email: { name: "Email", about: "Tries again to send anything that didn’t go first time", every: "10 minutes" },
  memberships: { name: "Memberships", about: "Renews, retries failed payments and ends what has run out", every: "Hour" },
  suspensions: { name: "Suspensions", about: "Ends suspensions whose time is up", every: "Hour" },
  reminders: { name: "Renewal reminders", about: "Sends the notices members are owed before they pay again", every: "Day" },
  retention: { name: "Retention", about: "Deletes what has been kept long enough, and its files", every: "Day" },
  figures: { name: "Figures", about: "Counts yesterday and the month so far", every: "Day" },
};
/** Who we may report something to. */
export const authorities: Record<string, string> = { nca: "National Crime Agency", police: "The police", other: "Another authority" };
/** Who is asking for an intimate picture to go. They have declared it, and we take them at their word unless something says otherwise. */
export const picturedAs: Record<string, string> = {
  self: "They say the picture is of them, and that they never agreed to it being here.",
  represented: "They say they’re acting for the person in the picture, who never agreed to it being here.",
};
/** What a member is told about a photograph that wasn't approved. The wording lives in profile.json. */
export const photoReasons: Record<PhotoRefusal, string> = {
  unclear: "Too dark, small or blurred to recognise anyone",
  someone_else: "Doesn’t show the member",
  revealing: "Nudity or sexual content",
  details: "Shows contact details or a private address",
  children: "Shows a child",
  copied: "Taken from somewhere else",
};
export const shortId = (id: string) => id.slice(0, 8).toUpperCase();
