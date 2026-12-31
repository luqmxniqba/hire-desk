import "server-only";
import { z } from "zod";
import { ask } from "./client";

export type CaseFacts = {
  category: string;
  reports: { category: string; source: string; details: string; hoursAgo: number; sameReporterAs?: number }[];
  signals: { kind: string; score: number }[];
  /** Earlier decisions about the same member, in words, newest first. */
  decisions: string[];
  accountAgeDays: number;
  evidenceKept: number;
};

const schema = z.object({
  summary: z.string().describe("What was reported and what is on record, at most 90 words, neutral"),
  check: z.array(z.string()).describe("Two to four things the reviewer could check next, each under 15 words"),
});

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const span = (hours: number) => (hours < 1.5 ? "about an hour" : hours < 48 ? `${Math.round(hours)} hours` : `${Math.round(hours / 24)} days`);

/** The facts on record in a sentence or two, with nothing inferred from them. */
export function plainSummary(facts: CaseFacts): string {
  const people = facts.reports.filter((report) => report.sameReporterAs === undefined).length;
  const hours = facts.reports.map((report) => report.hoursAgo);
  const lines: string[] = [];
  if (facts.reports.length > 0) {
    lines.push(
      `${plural(facts.reports.length, "report")} from ${plural(people, "member")}${facts.reports.length > 1 ? ` over ${span(Math.max(...hours) - Math.min(...hours))}` : ""}.`,
    );
    const kinds = [...new Set(facts.reports.map((report) => report.category.toLowerCase()))];
    lines.push(kinds.length === 1 ? `Reported as: ${kinds[0]}.` : `Reported as: ${kinds.join("; ")}.`);
  } else {
    lines.push("Opened by an automatic check. Nobody has reported this member.");
  }
  if (facts.signals.length > 0) {
    lines.push(`Open alerts: ${facts.signals.map((signal) => `${signal.kind.toLowerCase()} (${signal.score} of 100)`).join(", ")}.`);
  }
  lines.push(facts.decisions.length > 0 ? `Earlier decisions: ${facts.decisions.join("; ")}.` : "No earlier decisions about this account.");
  lines.push(`The account is ${facts.accountAgeDays < 1 ? "less than a day" : plural(facts.accountAgeDays, "day")} old.`);
  if (facts.evidenceKept > 0) lines.push(`${plural(facts.evidenceKept, "sealed copy", "sealed copies")} of what was reported can be opened below.`);
  return lines.join(" ");
}

/** Saves a reviewer some reading. It names no one, recommends no sanction and decides nothing. */
export async function summariseCase(facts: CaseFacts): Promise<{ source: "model" | "rules"; text: string }> {
  const written = await ask({
    instructions: [
      "You prepare case notes for a trained reviewer at a dating service. A person will read everything and decide.",
      "Summarise what was reported and what is on record. Be neutral: say 'the report says', never state an allegation as fact.",
      "Do not judge who is telling the truth, do not recommend a sanction, and do not speculate about anyone's motives, health, origin or orientation.",
      "If anything suggests a child, trafficking or somebody in immediate danger, say so in the first sentence.",
    ].join("\n"),
    content: JSON.stringify(facts, null, 2),
    schema,
  });
  if (!written?.summary.trim()) return { source: "rules", text: plainSummary(facts) };
  const checks = written.check.map((line) => line.trim()).filter(Boolean).slice(0, 4);
  return {
    source: "model",
    text: [written.summary.trim().slice(0, 900), ...(checks.length > 0 ? ["", "Worth checking:", ...checks.map((line) => `- ${line.slice(0, 160)}`)] : [])].join("\n"),
  };
}
