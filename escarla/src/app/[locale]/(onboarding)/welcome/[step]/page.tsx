import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  AboutStep, IdentityStep, IntentionsStep, InterestsStep, PhotographsStep, PlaceStep, PrivacyStep, StandardsStep, WordsStep,
} from "@/features/onboarding/step-forms";
import { StepFrame } from "@/features/onboarding/step-frame";
import { isStep, stepIndex, steps, type Step } from "@/features/onboarding/steps";
import { readDraft, type Draft } from "@/features/profile/data";
import { regionFor } from "@/i18n/config";
import { redirect } from "@/i18n/navigation";
import { openAreas } from "@/server/areas";
import { requireViewer, type Viewer } from "@/server/viewer";

export async function generateMetadata({ params }: PageProps<"/[locale]/welcome/[step]">): Promise<Metadata> {
  const { step } = await params;
  if (!isStep(step)) return {};
  const t = await getTranslations("onboarding.steps");
  return { title: t(`${step}.title`) };
}

export default async function StepPage({ params }: PageProps<"/[locale]/welcome/[step]">) {
  const { step } = await params;
  if (!isStep(step)) notFound();
  const viewer = await requireViewer({ allow: ["onboarding"] });
  const locale = await getLocale();
  if (viewer.status !== "onboarding") return redirect({ href: "/home", locale });
  // Later steps rely on earlier answers, so nobody can skip ahead by typing an address.
  if (stepIndex(step) > stepIndex(viewer.onboardingStep)) {
    return redirect({ href: `/welcome/${steps[stepIndex(viewer.onboardingStep)]}`, locale });
  }
  return (
    <StepFrame step={step} reached={viewer.onboardingStep}>
      {await formFor(step, await readDraft(viewer.userId), viewer)}
    </StepFrame>
  );
}

/** Each form receives only the answers it shows. */
async function formFor(step: Step, draft: Draft, viewer: Viewer): Promise<ReactNode> {
  switch (step) {
    case "about": {
      const { displayName, pronouns, birthDate, birthDateLocked } = draft;
      return <AboutStep draft={{ displayName, pronouns, birthDate, birthDateLocked }} />;
    }
    case "identity": {
      const { gender, genderDetail, seeking, ageMin, ageMax } = draft;
      return <IdentityStep draft={{ gender, genderDetail, seeking, ageMin, ageMax }} consented={draft.consents.has("sensitive_data")} />;
    }
    case "intentions":
      return <IntentionsStep draft={{ intentions: draft.intentions, pace: draft.pace }} />;
    case "place": {
      const areas = await openAreas(await getLocale(), draft.areaId);
      return (
        <PlaceStep
          draft={{ areaId: draft.areaId, languages: draft.languages.length > 0 ? draft.languages : [await getLocale()], distance: draft.distance }}
          areas={areas}
          unit={regionFor(viewer.country).distance}
        />
      );
    }
    case "interests":
      return <InterestsStep draft={{ interests: draft.interests, lifestyle: draft.lifestyle }} />;
    case "words": {
      const { headline, occupation, introduction, prompts } = draft;
      return <WordsStep draft={{ headline, occupation, introduction, prompts }} promptLimit={viewer.entitlements.prompt_limit} />;
    }
    case "photographs":
      return <PhotographsStep photos={draft.photos} limit={viewer.entitlements.photo_limit} />;
    case "privacy": {
      const { discoverable, locationPrecision, showDistance, showRecentlyActive } = draft.privacy;
      const { discreet, emailMatches, emailMessages } = draft;
      return (
        <PrivacyStep
          draft={{ discoverable, locationPrecision, showDistance, showRecentlyActive, discreet, emailMatches, emailMessages }}
        />
      );
    }
    case "standards":
      return <StandardsStep />;
  }
}
