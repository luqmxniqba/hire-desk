import type { ReportCategory } from "@/server/db/types.generated";
import { homeRegion, regions } from "@/i18n/config";
import { Notice } from "@/components/ui/notice";

/** The first things to do, in order. The full procedure is in docs/SAFEGUARDING.md. */
const steps: Partial<Record<ReportCategory, string[]>> = {
  immediate_danger: [
    `If somebody could be hurt now, call ${regions[homeRegion].emergencyNumber} before anything else. Say what you know and give this case’s reference.`,
    "Take the case, so nobody else assumes it’s being handled.",
    "Reply to the person who reported. Ask only what the emergency services need.",
    "Add a note saying who you spoke to, when, and any incident number.",
  ],
  underage: [
    "The account is already limited. Don’t lift that until age has been settled.",
    "Don’t ask the member for documents yourself. A new identity check settles it.",
    "If a child may have been contacted or harmed, treat it as somebody in danger and tell the safeguarding lead now.",
    "Never copy, download or forward a sexual image of a child. Leave it where it is, close it and tell the safeguarding lead, who reports it to the National Crime Agency.",
  ],
  coercion_or_trafficking: [
    `If somebody is at risk now, call ${regions[homeRegion].emergencyNumber}.`,
    "Don’t contact the person who was reported: it could put somebody else in danger.",
    "Tell the safeguarding lead, who decides about the police and the Modern Slavery Helpline.",
    "Keep everything. Don’t remove pictures or messages until the safeguarding lead agrees.",
  ],
  intimate_image_abuse: [
    "Remove the picture first, then investigate.",
    "Reply to the person affected the same day, with the Revenge Porn Helpline’s details.",
    "If anyone in the picture could be under 18, stop. Don’t copy it, and tell the safeguarding lead now.",
  ],
};
const always = ["Take the case, so nobody else assumes it’s being handled.", "Tell the safeguarding lead now, by phone.", "Write down what you did and when as you go."];

export function EmergencySteps({ category }: { category: ReportCategory }) {
  return (
    <Notice tone="danger" title="Emergency: do this first">
      <ol className="mt-1 list-decimal space-y-1.5 ps-5">
        {(steps[category] ?? always).map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </Notice>
  );
}
