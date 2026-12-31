import type { NextRequest } from "next/server";
import { safeEqual } from "@/server/crypto";
import { env } from "@/server/env";
import { isJobName, jobNames, runJob, type JobResult } from "@/server/jobs";

export const maxDuration = 300;

/** For the scheduler only. `all` runs every job in turn, for hosts that allow one schedule a day. */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/cron/[job]">): Promise<Response> {
  const { cronSecret } = env();
  const given = request.headers.get("authorization") ?? "";
  if (!cronSecret || !safeEqual(given, `Bearer ${cronSecret}`)) return new Response(null, { status: 404 });
  const { job } = await params;
  if (job !== "all" && !isJobName(job)) return new Response(null, { status: 404 });

  const results: JobResult[] = [];
  for (const name of job === "all" ? jobNames : [job]) results.push(await runJob(name));
  return Response.json({ results }, { status: results.every(({ ok }) => ok) ? 200 : 500, headers: { "cache-control": "no-store" } });
}
