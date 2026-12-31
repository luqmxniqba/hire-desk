import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Viewer } from "@/server/viewer";
import { asMember } from "@/server/db";
import { connect, newMember, refusal } from "../support/people";
import { standIn } from "../support/stand-in";

// Next.js finds the wording for a request by itself. Here the same files are read directly.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const [messages, vocabulary] = await Promise.all([import("@messages/en/messages.json"), import("@messages/en/vocabulary.json")]);
  return {
    getTranslations: ({ namespace }: { namespace: string }) =>
      Promise.resolve(createTranslator({ locale: "en", namespace: namespace as never, messages: { messages: messages.default, vocabulary: vocabulary.default } as never })),
  };
});

let provider: Awaited<ReturnType<typeof standIn>>;
let ada: string;
let ben: string;
let conversation: string;
const as = (userId: string) => ({ userId }) as Viewer;
const helping = (id: string, on: boolean) =>
  asMember(id, (tx) => tx.updateTable("privacy_settings").set({ writing_assistance: on }).where("user_id", "=", id).execute());

beforeAll(async () => {
  provider = await standIn();
  for (const [name, value] of Object.entries(provider.settings)) vi.stubEnv(name, value);
  ada = await newMember({ name: "Adelheid", gender: "woman" });
  ben = await newMember({ name: "Benedikt", gender: "man" });
  await asMember(ben, (tx) =>
    tx.updateTable("profiles").set({ headline: "Bread before nine", introduction: "I bake on Sundays and walk it off on Mondays." }).where("user_id", "=", ben).execute(),
  );
  conversation = await connect(ada, ben);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await provider.close();
});
beforeEach(async () => {
  provider.clear();
  await helping(ada, true);
  await helping(ben, true);
});

describe("ideas for a first message", () => {
  const openers = async () => (await import("@/server/assist/conversation")).openersFor(as(ada), "en", conversation, 0);

  it("sends what the other person wrote about themselves, and never who either of them is", async () => {
    provider.reply({ openers: ["What goes into the Sunday loaf?", "Where does the Monday walk go?", "Rye or sourdough?"] });
    expect(await openers()).toEqual({ source: "model", ideas: ["What goes into the Sunday loaf?", "Where does the Monday walk go?", "Rye or sourdough?"] });
    const material = provider.sent[0]!.body.messages[0]!.content;
    expect(material).toContain("Bread before nine");
    expect(material).toContain("City breaks");
    const everything = JSON.stringify(provider.sent[0]);
    for (const secret of ["Adelheid", "Benedikt", ada, ben, conversation, "example.test", "1988"]) expect(everything).not.toContain(secret);
  });

  it("puts every idea through the same checks as a message, and uses its own when none is left", async () => {
    provider.reply({ openers: ["Shall we move to WhatsApp?", "Could you lend me £200?", "Which walk next?", "   "] });
    expect(await openers()).toEqual({ source: "model", ideas: ["Which walk next?"] });
    provider.reply({ openers: ["Find me on Telegram"] });
    const plain = await openers();
    expect(plain.source).toBe("rules");
    expect(plain.ideas).toHaveLength(3);
  });

  it("is not offered to somebody outside the conversation, or who has switched help off", async () => {
    const { openersFor } = await import("@/server/assist/conversation");
    const stranger = await newMember();
    expect(await refusal(openersFor(as(stranger), "en", conversation, 0))).toBe("conversation_closed");
    await helping(ada, false);
    expect(await refusal(openers())).toBe("assistance_off");
    expect(provider.sent).toEqual([]);
  });

  it("keeps the profile of somebody who has switched help off on our own server", async () => {
    await helping(ben, false);
    expect(await openers()).toMatchObject({ source: "rules", ideas: [expect.any(String), expect.any(String), expect.any(String)] });
    expect(provider.sent).toEqual([]);
  });
});

describe("translation", () => {
  const translate = async (text: string, direction: { into: "en" | "es" } | { outOf: "en" | "es" }) =>
    (await import("@/server/assist/conversation")).translate(as(ada), text, "into" in direction ? { ...direction, by: ben } : direction);

  it("sends one message and nothing about whose it is", async () => {
    provider.reply({ translation: "¿Nos vemos el domingo?" });
    expect(await translate("Shall we meet on Sunday?", { into: "es" })).toBe("¿Nos vemos el domingo?");
    const { body } = provider.sent[0]!;
    expect(body.system).toContain("Translate into Spanish as spoken in Spain");
    expect(body.messages[0]!.content).toBe("<material>\nShall we meet on Sunday?\n</material>");
    expect(JSON.stringify(body)).not.toContain(ada);
  });

  it("says that it failed instead of showing something unreliable", async () => {
    provider.reply("", { stop: "refusal" });
    expect(await refusal(translate("Hola", { outOf: "es" }))).toBe("translation_failed");
    const { limits } = await import("@/lib/vocabulary");
    provider.reply({ translation: "a".repeat(limits.message * 2 + 1) });
    expect(await refusal(translate("Hola", { outOf: "es" }))).toBe("translation_failed");
    expect(await refusal(translate("", { outOf: "es" }))).toBe("invalid_request");
    await helping(ada, false);
    expect(await refusal(translate("Hola", { outOf: "es" }))).toBe("assistance_off");
    expect(provider.sent).toHaveLength(2);
  });
});

describe("translation of what somebody else wrote", () => {
  it("is refused when they have switched help off, without saying why", async () => {
    const { translate } = await import("@/server/assist/conversation");
    await helping(ben, false);
    expect(await refusal(translate(as(ada), "Nos vemos el domingo", { into: "en", by: ben }))).toBe("translation_declined");
    expect(provider.sent).toEqual([]);
    provider.reply({ translation: "See you on Sunday" });
    expect(await translate(as(ada), "Nos vemos el domingo", { outOf: "en" })).toBe("See you on Sunday");
  });
});

describe("answers from the help pages", () => {
  const ask = async (question: string) => (await import("@/server/assist/support")).answerFor(as(ada), "en", question);
  const question = "How do I cancel my membership?";

  it("answers only from our own articles, and names only those", async () => {
    provider.reply({ answered: true, answer: "In Settings, under Membership.", from: ["made-up-article"] });
    const reply = await ask(question);
    expect(reply).toMatchObject({ source: "model", answer: "In Settings, under Membership." });
    expect(reply.articles.length).toBeGreaterThan(0);
    expect(reply.articles.map(({ slug }) => slug)).not.toContain("made-up-article");
    const { body } = provider.sent[0]!;
    for (const { title } of reply.articles) expect(body.messages[0]!.content).toContain(title);
    expect(body.system).toContain("a person will reply");
  });

  it("offers the articles alone when they don't settle it, when help is off, or when nothing fits", async () => {
    provider.reply({ answered: false, answer: "Perhaps try", from: [] });
    expect(await ask(question)).toMatchObject({ source: "rules", answer: null });
    await helping(ada, false);
    expect(await ask(question)).toMatchObject({ source: "rules", answer: null });
    expect(await ask("zzzz qqqq")).toEqual({ source: "rules", answer: null, articles: [] });
    expect(provider.sent).toHaveLength(1);
  });
});
