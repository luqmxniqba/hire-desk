import { getLocale } from "next-intl/server";
import { steps, stepIndex } from "@/features/onboarding/steps";
import { redirect } from "@/i18n/navigation";
import { requireViewer } from "@/server/viewer";

/** Picks up wherever the person left off. */
export default async function WelcomePage() {
  const viewer = await requireViewer({ allow: ["onboarding"] });
  const locale = await getLocale();
  if (viewer.status !== "onboarding") return redirect({ href: "/home", locale });
  return redirect({ href: `/welcome/${steps[stepIndex(viewer.onboardingStep)]}`, locale });
}
