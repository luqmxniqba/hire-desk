import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

export type Sent = {
  path: string;
  headers: IncomingHttpHeaders;
  body: {
    model: string;
    system: string;
    messages: { role: string; content: string }[];
    output_config: { effort: string; format: { type: string; schema: Record<string, unknown> } };
    [setting: string]: unknown;
  };
};
type Reply = { status?: number; stop?: string; text?: string };

/**
 * Answers on this machine in place of the AI provider, so that what is sent, and what becomes of
 * each kind of answer, can be checked without a key and without anything leaving the machine.
 */
export async function standIn() {
  const sent: Sent[] = [];
  const replies: Reply[] = [];
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      sent.push({ path: request.url ?? "", headers: request.headers, body: JSON.parse(Buffer.concat(parts).toString("utf8")) as Sent["body"] });
      const { status = 200, stop = "end_turn", text = "" } = replies.shift() ?? {};
      response.writeHead(status, { "content-type": "application/json" });
      response.end(
        JSON.stringify(
          status === 200
            ? {
                id: "msg_stand_in", type: "message", role: "assistant", model: "stand-in", content: text ? [{ type: "text", text }] : [],
                stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
              }
            : { type: "error", error: { type: "api_error", message: "Not now" } },
        ),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    settings: {
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      ANTHROPIC_API_KEY: "stand-in-key",
      ASSIST_MODEL: "the-model-in-settings",
    },
    sent,
    /** What to say next. Anything not a string is sent as JSON. */
    reply: (answer: unknown, rest: Omit<Reply, "text"> = {}) => replies.push({ ...rest, text: typeof answer === "string" ? answer : JSON.stringify(answer) }),
    clear: () => {
      sent.length = 0;
      replies.length = 0;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
