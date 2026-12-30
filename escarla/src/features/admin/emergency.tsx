import { Notice } from "@/components/ui/notice";
import { homeRegion, regions } from "@/i18n/config";
import { helplines } from "@/lib/helplines";
import type { Priority, ReportCategory } from "@/server/db/types.generated";

/** A helpline by name and number, so nobody has to look it up. */
function line(key: string): string {
  const found = helplines.GB.find((entry) => entry.key === key)!;
  return `${found.name}${"phone" in found ? ` (${found.phone})` : ""}`;
}

/** The first things to do, in order. The full procedure is in docs/SAFEGUARDING.md. */
const steps: Partial<Record<ReportCategory, string[]>> = {
  immediate_danger: [
    `If somebody could be hurt now, call ${regions[homeRegion].emergencyNumber} before anything else. Say what you know and give this case’s reference.`,
    "Take the case, so nobody else assumes it’s being handled.",
    "Write to the person who reported. Ask only what the emergency services need.",
    "Add a note saying who you spoke to, when, and any incident number.",
  ],
  underage: [
    "If the account isn’t limited yet, limit it now, or ask a safety lead to. Don’t lift that until age has been settled.",
    "Never ask for a document yourself. If their age isn’t certain, use “Ask for an identity check”, beside their name.",
    "If a child may have been contacted or harmed, treat it as somebody in danger and tell the safeguarding lead now.",
    "Never copy, download or forward a sexual image of a child. Take it down, close it and tell the safeguarding lead, who reports it to the National Crime Agency.",
  ],
  coercion_or_trafficking: [
    `If somebody is at risk now, call ${regions[homeRegion].emergencyNumber}.`,
    "Don’t contact the person who was reported: it could put somebody else in danger.",
    `Tell the safeguarding lead, who decides about the police and the ${line("slavery")}.`,
    "Keep everything. Don’t remove pictures or messages until the safeguarding lead agrees.",
  ],
  intimate_image_abuse: [
    "If anybody in the picture could be under 18, take it down, close it and tell the safeguarding lead now. Don’t copy it or look at it again.",
    "Take the picture down first, with every copy, then investigate. By law it has to be gone within 48 hours of a report by the person in it, or by somebody acting for them.",
    "It only stays if it isn’t an intimate picture, or if whoever asks has nothing to do with the person in it. Write and tell them why before you close the case.",
    `Write to the person affected the same day, with the ${line("images")} and StopNCII.org, which stops the picture spreading to other sites.`,
  ],
};
const always = ["Take the case, so nobody else assumes it’s being handled.", "Tell the safeguarding lead now, by phone.", "Write down what you did and when as you go."];

export function EmergencySteps({ category, priority }: { category: ReportCategory; priority: Priority }) {
  const emergency = priority === "emergency";
  if (!emergency && !steps[category]) return null;
  return (
    <Notice tone={emergency ? "danger" : undefined} title={emergency ? "Emergency: do this first" : "Do this first"}>
      <ol className="mt-1 list-decimal space-y-1.5 ps-5">
        {(steps[category] ?? always).map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </Notice>
  );
}
