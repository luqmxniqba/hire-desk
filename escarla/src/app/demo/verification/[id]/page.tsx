import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Notice } from "@/components/ui/notice";
import { OutcomeButton } from "@/features/demo/demo-button";
import { asMember } from "@/server/db";
import { env } from "@/server/env";
import { requireViewer } from "@/server/viewer";

export const metadata: Metadata = { title: "Simulated identity check" };

const outcomes = [
  ["verified", "Everything matches", "Over 18, and the live photograph matches the document"],
  ["unclear", "The picture is unclear", "A person at Escarla reviews it. See it waiting in Administration, Identity checks"],
  ["expired", "The faces don’t match", "Also goes to a person, because a machine shouldn’t have the last word"],
  ["underage", "The document shows someone under 18", "The account is limited at once and an emergency case opens"],
] as const;

export default async function SimulatedVerification({ params }: { params: Promise<{ id: string }> }) {
  if (env().verificationProvider !== "simulated") notFound();
  const { id } = await params;
  const viewer = await requireViewer();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const check = await asMember(viewer.userId, (tx) =>
    tx.selectFrom("verifications").select("status").where("id", "=", id).where("user_id", "=", viewer.userId).executeTakeFirst(),
  );
  if (!check) notFound();
  if (check.status !== "started") redirect("/home");
  return (
    <div className="page-gutter mx-auto w-full max-w-2xl py-14 lg:py-20">
      <Notice tone="caution" title="This is a simulation">
        In live use you’d be on a specialist’s own site now, with a document and a camera. Nothing is collected here: choose
        the answer you’d like Escarla to receive.
      </Notice>
      <h1 className="type-display mt-12">What did the check find?</h1>
      <div className="mt-8 border-t border-line">
        {outcomes.map(([outcome, title, detail]) => (
          <OutcomeButton key={outcome} id={id} outcome={outcome} title={title} detail={detail} />
        ))}
      </div>
    </div>
  );
}
