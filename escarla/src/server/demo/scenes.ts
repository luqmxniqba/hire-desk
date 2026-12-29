import type { SignalKind, StaffRole } from "@/server/db/types.generated";
import type { ReportCategory, SupportTopic } from "@/lib/vocabulary";

/** What has been happening among the fictional members when the demonstration opens. */

export type Line = {
  from: string;
  /** Hours before now. */
  hours: number;
  text?: string;
  image?: string;
  caution?: "money" | "off_platform" | "link" | "investment";
};

export type Conversation = {
  between: [string, string];
  matchedHours: number;
  lines: Line[];
  /** Who has not yet read the last thing sent to them. */
  unreadBy?: string;
  archivedBy?: string;
};

export const conversations: Conversation[] = [
  {
    between: ["clara", "theo"],
    matchedHours: 172,
    unreadBy: "clara",
    lines: [
      { from: "theo", hours: 170, text: "Your line about where people stand to look at a painting has been on my mind all day. So where do you stand?" },
      { from: "clara", hours: 168.5, text: "Too close first, then the bench. You learn more from the bench." },
      { from: "theo", hours: 168.2, text: "I design public buildings and nobody has ever asked me where the bench goes. It should be the first question." },
      { from: "clara", hours: 149, text: "There’s a small show I keep going back to. One room, four benches, all in the right place." },
      { from: "theo", hours: 148.4, text: "Sold on the benches alone. Are you free on Thursday? I can do any time after six." },
      { from: "clara", hours: 147, text: "Thursday works. Shall we meet in the foyer, and decide about dinner once we’ve argued about the pictures?" },
      { from: "theo", hours: 146.8, text: "Perfect. I’ve told my sister where I’ll be. She says that’s the correct procedure." },
      { from: "clara", hours: 146.1, text: "Your sister sounds excellent. Half past six." },
      { from: "theo", hours: 51, text: "Home. You were right about the third bench." },
      { from: "clara", hours: 50.5, text: "I’m always right about benches. Thank you, that was a lovely evening." },
      { from: "theo", hours: 4.2, image: "staircase" },
      { from: "theo", hours: 4.1, text: "The library staircase I was telling you about. Fewer paintings, better chairs. Shall I show you?" },
    ],
  },
  {
    between: ["clara", "mateo"],
    matchedHours: 44,
    unreadBy: "clara",
    lines: [
      { from: "mateo", hours: 43, text: "A table near the kitchen is a serious request. I respect it." },
      { from: "clara", hours: 27, text: "It’s the only place you can tell whether they’re enjoying themselves." },
      { from: "mateo", hours: 22, text: "Mondays I’m off. There’s a market worth getting up early for, and coffee afterwards if you can stand the company." },
    ],
  },
  { between: ["clara", "james"], matchedHours: 9, lines: [] },
  {
    between: ["clara", "victor"],
    matchedHours: 74,
    lines: [
      { from: "victor", hours: 73, text: "Hello, how is your day going? You have a very kind face." },
      { from: "clara", hours: 72, text: "Hello. Busy, but good. What do you do?" },
      {
        from: "victor",
        hours: 71.5,
        text: "I’m in crypto trading. I could introduce you to the trading platform I use, it changed my life.",
        caution: "investment",
      },
    ],
  },
  {
    between: ["clara", "elias"],
    matchedHours: 700,
    archivedBy: "clara",
    lines: [
      { from: "elias", hours: 690, text: "I’ll guess the book: something short, translated, with a lake in it." },
      { from: "clara", hours: 688, text: "Annoyingly close. There was a river." },
    ],
  },
  {
    between: ["theo", "noor"],
    matchedHours: 260,
    lines: [
      { from: "noor", hours: 255, text: "Everyone asks architects about light. What do you do about sound?" },
      { from: "theo", hours: 254, text: "Cork, books and prayer. Mostly books." },
      { from: "noor", hours: 230, text: "I wove a wall hanging for a library once. The brief was one word: hush." },
      { from: "theo", hours: 229.5, text: "That’s the best brief I’ve ever heard. Did it work?" },
      { from: "noor", hours: 205, text: "Until the toddlers found the fringe." },
      { from: "theo", hours: 204, text: "I’d like to see it, and the damage." },
    ],
  },
  {
    between: ["theo", "adaeze"],
    matchedHours: 30,
    unreadBy: "theo",
    lines: [{ from: "adaeze", hours: 28, text: "An architect and an engineer. One of us is going to have to compromise." }],
  },
  {
    between: ["imogen", "rafael"],
    matchedHours: 330,
    unreadBy: "imogen",
    lines: [
      { from: "imogen", hours: 320, text: "What are you working on at the moment? I’m told all boats are female and all of them are late." },
      { from: "rafael", hours: 318, text: "Both true. A 1934 lugger, forty feet, very stubborn. We are fond of each other." },
      { from: "imogen", hours: 300, text: "I’m restoring a rose garden of about the same age and temperament." },
      { from: "rafael", hours: 296, text: "Then you know. You don’t restore it, you negotiate." },
      { from: "imogen", hours: 270, text: "I’m in Falmouth on the 14th for a client. Lunch somewhere with a view of your nemesis?" },
      { from: "rafael", hours: 268, text: "The café on the quay. Half the harbour will be there, and they’ll all pretend not to look." },
      { from: "rafael", hours: 18, image: "terrace" },
      { from: "rafael", hours: 17.9, text: "A client’s terrace in Cascais. I’m told this counts as work. Back well before the 14th." },
    ],
  },
  { between: ["imogen", "sebastian"], matchedHours: 52, lines: [] },
];

export const likes: { from: string; to: string; hours: number; note?: string }[] = [
  { from: "kenji", to: "clara", hours: 20, note: "You mentioned short films. I have a list, and opinions." },
  { from: "rafael", to: "clara", hours: 31 },
  { from: "arjun", to: "clara", hours: 66 },
  { from: "ari", to: "clara", hours: 90, note: "That coat. Whoever cut it understood shoulders." },
  { from: "clara", to: "daniel", hours: 26 },
  { from: "camille", to: "theo", hours: 14, note: "Tell me what a library smells of on its first day." },
  { from: "saoirse", to: "theo", hours: 40 },
  { from: "theo", to: "zara", hours: 49 },
  { from: "idris", to: "imogen", hours: 12 },
  { from: "james", to: "imogen", hours: 35 },
  { from: "kenji", to: "noor", hours: 70 },
  { from: "luca", to: "noor", hours: 81 },
];

export const favourites: [string, string][] = [
  ["clara", "kenji"],
  ["clara", "robin"],
  ["theo", "camille"],
  ["theo", "mei"],
  ["imogen", "daniel"],
];

/** Accounts that exist only to give the safety and support teams something to look at. */
export type Extra = {
  key: string;
  name: string;
  age: number;
  gender: "man" | "woman";
  area: string;
  occupation: string;
  headline: string;
  introduction: string;
  status: "active" | "restricted" | "suspended" | "banned";
  verification: "verified" | "needs_review";
  photo: "approved" | "pending";
  alt: string;
  joinedDaysAgo: number;
};

export const extras: Extra[] = [
  {
    key: "victor", name: "Victor", age: 48, gender: "man", area: "london", occupation: "Private investor",
    headline: "Life is about freedom.", introduction: "Entrepreneur and traveller. Ask me how I retired early.",
    status: "active", verification: "verified", photo: "approved", alt: "A hotel lobby in the evening", joinedDaysAgo: 6,
  },
  {
    key: "jordan", name: "Jordan", age: 18, gender: "man", area: "leeds", occupation: "",
    headline: "New here", introduction: "Just looking around.",
    status: "restricted", verification: "verified", photo: "approved", alt: "A white terrace above the sea", joinedDaysAgo: 2,
  },
  {
    key: "marcus", name: "Marcus", age: 41, gender: "man", area: "birmingham", occupation: "Film producer",
    headline: "Ask me about the job.", introduction: "I work in film and travel most of the year.",
    status: "active", verification: "needs_review", photo: "pending", alt: "A man in a café", joinedDaysAgo: 1,
  },
  {
    key: "vivienne", name: "Vivienne", age: 43, gender: "woman", area: "brighton", occupation: "Consultant",
    headline: "Quality time.", introduction: "Good company for good evenings.",
    status: "suspended", verification: "verified", photo: "approved", alt: "A figure in silhouette beside a curtained window", joinedDaysAgo: 38,
  },
  {
    key: "oliver", name: "Oliver", age: 39, gender: "man", area: "bath", occupation: "Conservation architect",
    headline: "I repair old roofs and older clocks.", introduction: "Recently moved back to Bath and looking for reasons to leave the scaffolding.",
    status: "active", verification: "needs_review", photo: "pending", alt: "Someone walking away beneath stone arches", joinedDaysAgo: 1,
  },
  {
    key: "beatrix", name: "Beatrix", age: 57, gender: "woman", area: "kent", occupation: "Translator",
    headline: "Four languages, one good armchair.", introduction: "I translate novels nobody has heard of and I’m prepared to defend every one.",
    status: "active", verification: "needs_review", photo: "approved", alt: "An envelope and a brass key on a dark table", joinedDaysAgo: 9,
  },
  {
    key: "grant", name: "Grant", age: 51, gender: "man", area: "glasgow", occupation: "",
    headline: "Straight to the point.", introduction: "Not here to waste time.",
    status: "banned", verification: "verified", photo: "approved", alt: "The dining car of an old train, passing the sea", joinedDaysAgo: 60,
  },
];

export const staff: { key: string; name: string; role: StaffRole }[] = [
  { key: "staff-owner", name: "Morgan Ellis", role: "owner" },
  { key: "staff-safety", name: "Nadia Rahman", role: "safety_lead" },
  { key: "staff-moderator", name: "Tom Okafor", role: "moderator" },
  { key: "staff-support", name: "Inês Duarte", role: "support" },
  { key: "staff-finance", name: "Callum Reid", role: "finance" },
  { key: "staff-analyst", name: "Hana Sato", role: "analyst" },
];

export type Case = {
  subject: string;
  category: ReportCategory;
  priority: "routine" | "urgent" | "emergency";
  status: "open" | "in_review" | "closed";
  assignedTo?: string;
  openedHours: number;
  outcome?: string;
  reports: { by: string; hours: number; category: ReportCategory; details: string; source: "profile" | "message" | "photo"; evidence?: string }[];
  notes?: { by: string; hours: number; text: string }[];
};

export const cases: Case[] = [
  {
    subject: "jordan",
    category: "underage",
    priority: "emergency",
    status: "open",
    openedHours: 0.4,
    reports: [
      {
        by: "priya",
        hours: 0.4,
        category: "underage",
        details: "He told me he is still at school and sitting exams this summer. The profile says 18.",
        source: "profile",
      },
    ],
  },
  {
    subject: "victor",
    category: "scam_or_fraud",
    priority: "urgent",
    status: "in_review",
    assignedTo: "staff-moderator",
    openedHours: 30,
    reports: [
      {
        by: "camille",
        hours: 30,
        category: "scam_or_fraud",
        details: "Third message was about a trading platform with guaranteed profits.",
        source: "message",
        evidence: "I earn enough from the platform that I don’t need to work. I can guide you, the profits are guaranteed.",
      },
      {
        by: "saoirse",
        hours: 21,
        category: "scam_or_fraud",
        details: "Same script as a friend was sent last week. He would not talk about anything else.",
        source: "message",
        evidence: "You only need to open an account with £250 to start. I will show you each step.",
      },
    ],
    notes: [{ by: "staff-moderator", hours: 19, text: "Two independent reports with the same script. Checking for linked accounts before deciding." }],
  },
  {
    subject: "vivienne",
    category: "soliciting_payment",
    priority: "urgent",
    status: "closed",
    assignedTo: "staff-safety",
    openedHours: 122,
    notes: [{ by: "staff-moderator", hours: 120, text: "The reported message names a price for meeting. A suspension needs a safety lead, so I’ve passed it to Nadia." }],
    outcome: "Offer of paid time confirmed in the reported message. Suspended for 30 days.",
    reports: [
      {
        by: "daniel",
        hours: 122,
        category: "soliciting_payment",
        details: "She asked for a fee before agreeing to meet.",
        source: "message",
        evidence: "I’m happy to meet but my time has a price. £300 for dinner, more if you’d like me to stay.",
      },
    ],
  },
  {
    subject: "grant",
    category: "harassment",
    priority: "routine",
    status: "closed",
    assignedTo: "staff-safety",
    openedHours: 700,
    outcome: "Repeated abusive messages after being asked to stop, following an earlier warning. Account closed.",
    reports: [
      {
        by: "zara",
        hours: 700,
        category: "harassment",
        details: "He kept writing after I said I wasn’t interested, and it became insulting.",
        source: "message",
        evidence: "You think you’re too good for me? You’ll regret being so rude.",
      },
    ],
  },
  {
    subject: "sebastian",
    category: "other",
    priority: "routine",
    status: "open",
    openedHours: 11,
    reports: [
      {
        by: "mei",
        hours: 11,
        category: "other",
        details: "Nothing alarming. He mentioned he shares the account with his secretary, which didn’t seem right.",
        source: "message",
        evidence: "My secretary helps me with the replies, I hope you don’t mind.",
      },
    ],
  },
];

export const signals: { user: string; kind: SignalKind; score: number; hours: number; detail: Record<string, string | number> }[] = [
  { user: "victor", kind: "payment_solicitation", score: 88, hours: 5, detail: { source: "message", message: "message:held" } },
  { user: "marcus", kind: "duplicate_photo", score: 92, hours: 20, detail: { matches: "daniel", distance: 2 } },
  { user: "victor", kind: "copied_messages", score: 78, hours: 29, detail: { conversations: 6, hours: 24 } },
  { user: "victor", kind: "suspicious_link", score: 70, hours: 30, detail: { rule: "investment" } },
  { user: "marcus", kind: "velocity", score: 55, hours: 18, detail: { likes: 20, minutes: 4 } },
  { user: "mateo", kind: "off_platform_pressure", score: 30, hours: 100, detail: { rule: "phone_number" } },
];

/** A message waiting for a person to decide whether it should be delivered. */
export const heldMessage = {
  between: ["victor", "helena"] as [string, string],
  matchedHours: 50,
  text: "I’m stuck at the airport and my card has been blocked. Could you send me £200 until Friday?",
  hours: 5,
};

export type Ticket = {
  by: string;
  topic: SupportTopic;
  subject: string;
  status: "open" | "waiting_on_member" | "resolved";
  hours: number;
  thread: { from: "member" | string; hours: number; text: string }[];
};

export const tickets: Ticket[] = [
  {
    by: "priya", topic: "safety", subject: "Reporting something from a conversation I ended", status: "open", hours: 3,
    thread: [{ from: "member", hours: 3, text: "I ended a connection yesterday and now I think I should have reported one of the messages. Is it too late?" }],
  },
  {
    by: "imogen", topic: "membership", subject: "Changing to yearly later on", status: "open", hours: 26,
    thread: [{ from: "member", hours: 26, text: "If I start with a monthly membership, can I move to yearly without losing the month I’ve paid for?" }],
  },
  {
    by: "luca", topic: "verification", subject: "New passport", status: "waiting_on_member", hours: 70,
    thread: [
      { from: "member", hours: 70, text: "My passport was renewed last week. Do I need to do the identity check again?" },
      { from: "staff-support", hours: 61, text: "Not at the moment. Your check stays valid for two years from the day it was completed, whichever document you used. Is anything on your profile showing as unverified?" },
    ],
  },
  {
    by: "clara", topic: "privacy", subject: "One photograph for connections only", status: "resolved", hours: 300,
    thread: [
      { from: "member", hours: 300, text: "Can I keep one photograph back until I’ve connected with someone?" },
      { from: "staff-support", hours: 296, text: "Yes. Open Profile, choose the photograph and set it to Connections. Anyone else will see that it exists, behind the veil, and nothing more." },
      { from: "member", hours: 290, text: "Found it, thank you." },
    ],
  },
  {
    by: "james", topic: "account", subject: "Changing my display name", status: "resolved", hours: 520,
    thread: [
      { from: "member", hours: 520, text: "I go by Jamie these days. Is that allowed?" },
      { from: "staff-support", hours: 515, text: "Of course. A display name can be any name you’re really known by. You can change it under Profile." },
    ],
  },
];
