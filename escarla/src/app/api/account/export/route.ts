import { z } from "zod";
import { currentPassword } from "@/features/auth/schema";
import { recordActivity } from "@/server/account";
import { isSameOrigin, refusal, requestLocale } from "@/server/api";
import { auth } from "@/server/auth";
import { DomainError } from "@/server/errors";
import { exportFor } from "@/server/export";
import { enforceLimit } from "@/server/rate-limit";
import { demandViewer } from "@/server/viewer";

/** Open to people whose account is paused, suspended or closing too: their data is still theirs. */
export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOrigin(request)) throw new DomainError("not_permitted");
    const viewer = await demandViewer({ allow: ["onboarding", "paused", "suspended", "banned", "deletion_scheduled"] });
    const input = z.object({ password: currentPassword }).safeParse(await request.json().catch(() => null));
    if (!input.success) throw new DomainError("password_wrong");
    await enforceLimit("sign-in:email", viewer.email);
    if (!(await (await auth()).checkPassword(input.data.password))) throw new DomainError("password_wrong");
    await enforceLimit("export", viewer.userId);
    const data = await exportFor(viewer);
    await recordActivity(viewer.userId, "data_exported");
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": 'attachment; filename="escarla.json"',
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return refusal(error, requestLocale(request));
  }
}
