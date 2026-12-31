import { webcrypto } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { newId } from "@/lib/plain-http";

afterEach(() => vi.unstubAllGlobals());

it("identifiers are the same kind where browsers leave out randomUUID", () => {
  const usual = z.uuidv4();
  expect(usual.safeParse(newId()).success).toBe(true);
  vi.stubGlobal("crypto", { getRandomValues: (bytes: Uint8Array<ArrayBuffer>) => webcrypto.getRandomValues(bytes) });
  const made = Array.from({ length: 500 }, () => newId());
  expect(new Set(made).size).toBe(500);
  for (const id of made) expect(usual.safeParse(id).success, id).toBe(true);
});
