import type { SignalKind } from "@/server/db/types.generated";

/**
 * First-line checks on text, in English and Spanish. Plain rules rather than a model: they are
 * instant, they work when no assistance provider is connected, and every decision can be
 * explained to the member and to a reviewer.
 *
 * Three outcomes:
 *   deliver  nothing notable, or something worth a quiet caution to the recipient
 *   nudge    the sender is asked to think again, and may still send it
 *   hold     not delivered until a person has looked
 *
 * Nobody is suspended by this code. It can only pause a message and raise a signal.
 */

export type Finding = {
  kind: SignalKind;
  /** 1 to 100. Orders the review queue; it is not a probability. */
  score: number;
  outcome: "deliver" | "nudge" | "hold";
};

export type Assessment = {
  outcome: "deliver" | "nudge" | "hold";
  findings: Finding[];
  /** Key under messages.caution shown beside the message, or null. */
  caution: "money" | "off_platform" | "link" | "investment" | null;
};

type Rule = Finding & { pattern: RegExp; caution?: Assessment["caution"] };

/** Undoes the usual disguises: accents, look-alike digits inside words, spaced-out letters. */
export function normalise(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, "")
    .toLowerCase()
    .replace(/(?<=[a-z])[0135@$](?=[a-z])/g, (c) => ({ "0": "o", "1": "i", "3": "e", "5": "s", "@": "a", $: "s" })[c]!)
    .replace(/\b(?:[a-z][ .*_-]){3,}[a-z]\b/g, (run) => run.replace(/[ .*_-]/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

const money = String.raw`(?:[£€$]\s?\d[\d,.]*k?|\d[\d,.]*k?\s?(?:£|€|\$|gbp|eur|usd|pounds?|quid|euros?|dollars?|libras|dolares|pavos))`;
const period = String.raw`(?:an?|per|each|every|/|por|la|al|cada)\s?(?:hour|hr|night|meet(?:ing)?|date|visit|week|month|session|hora|noche|encuentro|cita|semana|mes|sesion)`;

const rules: Rule[] = [
  // Paid arrangements and sexual services ------------------------------------------------------
  {
    kind: "payment_solicitation",
    score: 90,
    outcome: "hold",
    pattern: new RegExp(`${money}\\s?${period}\\b`),
  },
  {
    kind: "payment_solicitation",
    score: 85,
    outcome: "hold",
    pattern:
      /\b(?:ppm|pay ?per ?(?:meet|date|visit)|p4p|full service|gfe|incall|outcall|escort(?:ing)?s?|happy ending|servicios? sexual(?:es)?|pago por (?:encuentro|cita))\b/,
  },
  {
    kind: "payment_solicitation",
    score: 80,
    outcome: "hold",
    pattern:
      /\b(?:(?:your|my|a|weekly|monthly|an) allowance|sugar ?(?:daddy|baby|mummy|mommy)|what (?:are|is) your rates?|how much do you (?:charge|want|cost)|cuanto (?:cobras|quieres|cuestas)|tus? tarifas?|una? (?:mesada|asignacion mensual))\b/,
  },
  // Requests for money -----------------------------------------------------------------------
  {
    kind: "payment_solicitation",
    score: 70,
    outcome: "hold",
    pattern:
      /\b(?:(?:send|wire|transfer|lend|loan) me (?:some |the |a |any )?(?:money|cash|funds|[£€$]?\d[\d,.]*)|(?:need|borrow) (?:some |the |a little )?(?:money|cash) (?:for|to|until)|(?:enviame|mandame|prestame|transfiereme) (?:algo de |el |un poco de )?(?:dinero|\d[\d,.]*))\b/,
    caution: "money",
  },
  {
    kind: "payment_solicitation",
    score: 65,
    outcome: "hold",
    pattern:
      /\b(?:gift ?cards?|steam cards?|western union|moneygram|sort code|account number|iban|bank details|cash ?app|venmo|tarjetas? (?:de )?regalo|datos bancarios|numero de cuenta)\b/,
    caution: "money",
  },
  {
    kind: "suspicious_link",
    score: 70,
    outcome: "nudge",
    pattern:
      /\b(?:(?:crypto|bitcoin|btc|usdt|forex|trading) (?:platform|account|signals?|investment|profits?)|invest(?:ment)? (?:opportunity|platform|with me)|guaranteed (?:returns?|profits?)|(?:plataforma|oportunidad) de (?:inversion|trading)|invertir en (?:cripto|bitcoin)|ganancias garantizadas)\b/,
    caution: "investment",
  },
  // Threats and coercion ---------------------------------------------------------------------
  {
    kind: "coercive_language",
    score: 95,
    outcome: "hold",
    pattern:
      /\b(?:i(?:'| a)?ll? (?:will )?(?:post|leak|share|send|publish) (?:your|those|the) (?:pics?|pictures?|photos?|nudes?|videos?)|i know where you (?:live|work)|(?:pay|send|do it|do what i say),? or (?:i(?:'| wi)ll|everyone)|(?:i(?:'| wi)ll|gonna|going to) (?:hurt|kill|ruin|find) you|voy a (?:publicar|difundir|compartir|enviar) tus (?:fotos|videos)|se donde (?:vives|trabajas)|te voy a (?:matar|hacer dano|arruinar|encontrar))\b/,
  },
  // Anyone who may be under eighteen ----------------------------------------------------------
  {
    kind: "possible_minor",
    score: 100,
    outcome: "hold",
    // "I'm 16" counts unless a unit follows: minutes, miles, weeks and so on.
    pattern: new RegExp(
        String.raw`\b(?:i(?:'?m| am| just turned| turn|'?ll be) (?:only |just |actually )?(?:1[0-7]|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)\b(?!\s?(?:min|mile|metre|meter|km|kilo|hour|hr|day|week|month|minute|second|stone|lbs?|percent|%|am\b|pm\b|st\b|nd\b|rd\b|th\b|[:/-]|[.,]\d|days|of\b|and a half (?:hour|mile)|times|people|floors?|pages?|chapters?|episodes?))` +
          String.raw`|(?:tengo|cumplo) (?:solo )?(?:1[0-7]|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete)(?: anos\b|(?=[.,!?]|$))` +
          String.raw`|(?:revising for|sitting|taking|doing) my gcses?|(?:i'?m )?(?:in|estoy en) (?:year (?:9|10|11)|(?:9th|10th|11th) grade|la eso|(?:primero|segundo|tercero|cuarto) de la eso))`,
      ),
  },
  // Leaving the platform early -----------------------------------------------------------------
  {
    kind: "off_platform_pressure",
    score: 30,
    outcome: "nudge",
    pattern:
      /\b(?:whats ?app|telegram|signal me|snap ?chat|snap me|kik me|wechat|text me (?:on|at)|add me on|my number is|escribeme (?:a|al|por)|mi numero es|agregame (?:a|en))\b/,
    caution: "off_platform",
  },
  {
    kind: "off_platform_pressure",
    score: 30,
    outcome: "nudge",
    pattern: /(?:\+?\d[\s().-]?){9,}\d|\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/,
    caution: "off_platform",
  },
  {
    kind: "suspicious_link",
    score: 45,
    outcome: "nudge",
    pattern:
      /https?:\/\/|\bwww\.|\b(?:bit\.ly|tinyurl\.com|t\.me|wa\.me|goo\.gl|cutt\.ly|rb\.gy|onlyfans\.com|linktr\.ee)\b|\b[a-z0-9-]{2,}\.(?:com|net|org|info|xyz|top|live|club|io|co|me|site|online|shop)(?:\/|\b)/,
    caution: "link",
  },
];

const severity = { deliver: 0, nudge: 1, hold: 2 } as const;

export function assessMessage(
  text: string,
  context: {
    /** How many messages the two people have exchanged. Swapping numbers is normal later on. */
    exchanged: number;
    /** The sender has already read the notice and chosen to go ahead. */
    confirmed?: boolean;
  },
): Assessment {
  const plain = normalise(text);
  const established = context.exchanged >= 20;
  const findings: Finding[] = [];
  let caution: Assessment["caution"] = null;
  let outcome: Assessment["outcome"] = "deliver";

  for (const rule of rules) {
    if (!rule.pattern.test(plain)) continue;
    if (rule.kind === "off_platform_pressure" && established) continue;
    if (!findings.some((finding) => finding.kind === rule.kind && finding.score >= rule.score)) {
      findings.push({ kind: rule.kind, score: rule.score, outcome: rule.outcome });
    }
    const effective = rule.outcome === "nudge" && context.confirmed ? "deliver" : rule.outcome;
    if (severity[effective] > severity[outcome]) outcome = effective;
    caution ??= rule.caution ?? null;
  }
  return { outcome, findings, caution: outcome === "hold" ? null : caution };
}

/**
 * Profiles are public to other members, so the bar is lower: contact details and commercial
 * language are refused outright, with an explanation, before anything is saved.
 */
export type ProfileProblem = "contact_details" | "commercial" | "possible_minor";

export function assessProfileText(text: string): ProfileProblem | null {
  const { findings } = assessMessage(text, { exchanged: 0 });
  const kinds = new Set(findings.map((finding) => finding.kind));
  if (kinds.has("possible_minor")) return "possible_minor";
  if (kinds.has("payment_solicitation")) return "commercial";
  if (kinds.has("off_platform_pressure") || kinds.has("suspicious_link")) return "contact_details";
  return null;
}

/** Collapses a message to its skeleton, so near-identical copies share a fingerprint. */
export function fingerprintSource(text: string): string | null {
  const skeleton = normalise(text).replace(/[^a-z0-9]+/g, "");
  return skeleton.length >= 40 ? skeleton : null;
}
