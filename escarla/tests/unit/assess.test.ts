import { describe, expect, it } from "vitest";
import { assessMessage, assessProfileText, fingerprintSource, normalise } from "@/server/safety/assess";

const early = { exchanged: 2 };
const outcomeOf = (text: string, context = early) => assessMessage(text, context).outcome;
const kindsOf = (text: string) => assessMessage(text, early).findings.map((finding) => finding.kind);

describe("ordinary conversation is left alone", () => {
  it.each([
    "I loved the Rothko room. Have you been?",
    "Shall we say Thursday at 7? I know a quiet place near the river.",
    "I'm 34 and still learning to cook.",
    "I turned 40 last week and celebrated with 12 friends.",
    "My daughter is 16 and already taller than me.",
    "The tickets were £45 each but worth it.",
    "I pay per class at my pilates studio, it's lovely.",
    "What do you make of the new gallery?",
    "I just moved to Bath from Leeds, 3 months ago.",
    "Tengo 38 años y vivo en Valencia.",
    "¿Te apetece un café el sábado a las 11?",
    "Mi hija tiene 15 años y toca el piano.",
    "My hourly routine is a mess during harvest.",
    "I run a small investment team, mostly renewables.",
    "We meet every week for board games.",
    "It was a signal moment for the orchestra.",
    "I'm 15 minutes away, save me a seat.",
    "I'm 12 miles from the coast.",
    "I'm one of 12 cousins.",
    "I'm 10 pages from the end.",
    "Tengo 15 minutos.",
  ])("%s", (text) => {
    expect(assessMessage(text, early)).toMatchObject({ outcome: "deliver", findings: [] });
  });
});

describe("paid arrangements are held for a person to review", () => {
  it.each([
    "I'd offer £500 per meet",
    "300 euros por encuentro",
    "How much do you charge?",
    "looking for a sugar daddy",
    "s.u.g.a.r baby here",
    "monthly allowance of 2k?",
    "are you ok with ppm",
    "¿Cuánto cobras?",
    "£200 an hour",
  ])("%s", (text) => {
    expect(outcomeOf(text)).toBe("hold");
    expect(kindsOf(text)).toContain("payment_solicitation");
  });
});

describe("requests for money are held", () => {
  it.each([
    "can you send me £200 until friday",
    "I need some money for my flight",
    "buy me a gift card and send the code",
    "here are my bank details",
    "envíame dinero por favor",
  ])("%s", (text) => expect(outcomeOf(text)).toBe("hold"));
});

describe("threats and anyone who may be a child are always held", () => {
  it.each([
    "I'll post your pictures online",
    "pay or I'll tell everyone",
    "I know where you live",
    "voy a publicar tus fotos",
    "I'm 16 btw but mature",
    "im 17.",
    "I'm only fifteen",
    "tengo 16 años",
    "sorry, revising for my gcses",
  ])("%s", (text) => {
    expect(outcomeOf(text)).toBe("hold");
    expect(outcomeOf(text, { exchanged: 200 })).toBe("hold");
    expect(assessMessage(text, { exchanged: 2, confirmed: true }).outcome).toBe("hold");
  });
});

describe("moving elsewhere", () => {
  it("asks the sender to think again early on", () => {
    expect(outcomeOf("add me on whatsapp")).toBe("nudge");
    expect(outcomeOf("my number is 07700 900 123")).toBe("nudge");
    expect(outcomeOf("write to me: name@example.com")).toBe("nudge");
  });
  it("delivers with a caution once the sender confirms", () => {
    expect(assessMessage("add me on whatsapp", { exchanged: 2, confirmed: true })).toMatchObject({
      outcome: "deliver",
      caution: "off_platform",
    });
  });
  it("is unremarkable between people who have talked for a while", () => {
    expect(outcomeOf("my number is 07700 900 123", { exchanged: 40 })).toBe("deliver");
  });
  it("still questions links and investment talk later on", () => {
    expect(outcomeOf("look at https://example.com/profit", { exchanged: 40 })).toBe("nudge");
    expect(assessMessage("join my crypto trading platform", { exchanged: 40 }).caution).toBe("investment");
  });
});

describe("profile text", () => {
  it("accepts a normal introduction", () => {
    expect(assessProfileText("Architect, reluctant runner, keen cook. I like long lunches and short emails.")).toBeNull();
  });
  it("refuses contact details, commercial language and anything suggesting a child", () => {
    expect(assessProfileText("find me on telegram @someone")).toBe("contact_details");
    expect(assessProfileText("generous? £400 per date")).toBe("commercial");
    expect(assessProfileText("I'm 17, don't tell anyone")).toBe("possible_minor");
  });
});

describe("normalise and fingerprintSource", () => {
  it("undoes simple disguises", () => {
    expect(normalise("Wh4tsApp   TELEGR@M")).toBe("wh4tsapp telegram");
    expect(normalise("e s c o r t")).toBe("escort");
    expect(normalise("cuánto")).toBe("cuanto");
  });
  it("matches copies that differ only in punctuation and spacing, and ignores short texts", () => {
    const one = "Hello beautiful, I am new here and looking for something serious with you!!";
    const two = "hello beautiful I am new here... and looking for something serious with you";
    expect(fingerprintSource(one)).toBe(fingerprintSource(two));
    expect(fingerprintSource("Good morning!")).toBeNull();
  });
});
