"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ChoiceCard, ChoiceChip, Fieldset, Switch } from "@/components/ui/choice";
import { Notice } from "@/components/ui/notice";
import type { Draft, OwnPhoto } from "@/features/profile/data";
import {
  AboutFields,
  IdentityFields,
  IntentionFields,
  InterestFields,
  PlaceFields,
  type AreaOption,
} from "@/features/profile/fields";
import { PhotoManager } from "@/features/profile/photo-manager";
import { WordsFields } from "@/features/profile/words-fields";
import { Link } from "@/i18n/navigation";
import { locationPrecisions, type LocationPrecision } from "@/lib/vocabulary";
import {
  submitAbout,
  submitIdentity,
  submitIntentions,
  submitInterests,
  submitPhotographs,
  submitPlace,
  submitPrivacy,
  submitStandards,
  submitWords,
} from "./actions";
import { StepForm } from "./step-form";

export function AboutStep({
  draft,
}: {
  draft: Pick<Draft, "displayName" | "pronouns" | "birthDate" | "birthDateLocked">;
}) {
  return (
    <StepForm step="about" action={submitAbout}>
      {(errors) => <AboutFields value={draft} errors={errors} />}
    </StepForm>
  );
}

export function IdentityStep({
  draft,
  consented,
}: {
  draft: Pick<Draft, "gender" | "genderDetail" | "seeking" | "ageMin" | "ageMax">;
  consented: boolean;
}) {
  const t = useTranslations("onboarding.consent");
  return (
    <StepForm step="identity" action={submitIdentity}>
      {(errors) => (
        <>
          <IdentityFields value={draft} errors={errors} />
          <div className="mt-10 border-t border-line pt-2">
            <ChoiceCard
              type="checkbox"
              name="consent"
              defaultChecked={consented}
              title={t("sensitive")}
              error={errors.consent}
              className="border-b-0"
            />
          </div>
        </>
      )}
    </StepForm>
  );
}

export function IntentionsStep({ draft }: { draft: Pick<Draft, "intentions" | "pace"> }) {
  return (
    <StepForm step="intentions" action={submitIntentions}>
      {(errors) => <IntentionFields value={draft} errors={errors} />}
    </StepForm>
  );
}

export function PlaceStep({
  draft,
  areas,
  unit,
}: {
  draft: Pick<Draft, "areaId" | "languages" | "distance">;
  areas: AreaOption[];
  unit: "miles" | "kilometres";
}) {
  return (
    <StepForm step="place" action={submitPlace}>
      {(errors) => <PlaceFields value={draft} areas={areas} unit={unit} errors={errors} />}
    </StepForm>
  );
}

export function InterestsStep({ draft }: { draft: Pick<Draft, "interests" | "lifestyle"> }) {
  return (
    <StepForm step="interests" action={submitInterests}>
      {(errors) => <InterestFields value={draft} errors={errors} />}
    </StepForm>
  );
}

export function WordsStep({
  draft,
  promptLimit,
}: {
  draft: Pick<Draft, "headline" | "occupation" | "introduction" | "prompts">;
  promptLimit: number;
}) {
  return (
    <StepForm step="words" action={submitWords}>
      {(errors) => <WordsFields value={draft} promptLimit={promptLimit} errors={errors} />}
    </StepForm>
  );
}

export function PhotographsStep({ photos, limit }: { photos: OwnPhoto[]; limit: number }) {
  const t = useTranslations("onboarding");
  const [count, setCount] = useState(photos.length);
  return (
    <StepForm
      step="photographs"
      action={submitPhotographs}
      submit={count === 0 ? t("skip") : undefined}
    >
      {() => (
        <>
          <PhotoManager photos={photos} limit={limit} onChange={(next) => setCount(next.length)} />
          {count === 0 ? <Notice className="mt-8">{t("photoNeeded")}</Notice> : null}
        </>
      )}
    </StepForm>
  );
}

export function PrivacyStep({
  draft,
}: {
  draft: {
    discoverable: boolean;
    locationPrecision: LocationPrecision;
    showDistance: boolean;
    showRecentlyActive: boolean;
    discreet: boolean;
    emailMatches: boolean;
    emailMessages: boolean;
  };
}) {
  const t = useTranslations("settings.privacy");
  const n = useTranslations("settings.notifications");
  const v = useTranslations("vocabulary.precision");
  return (
    <StepForm step="privacy" action={submitPrivacy}>
      {(errors) => (
        <div className="grid gap-10">
          <div className="divide-y divide-line border-y border-line">
            <Switch
              name="discoverable"
              defaultChecked={draft.discoverable}
              label={t("discoverable")}
              detail={t("discoverableDetail")}
            />
            <Switch
              name="show_distance"
              defaultChecked={draft.showDistance}
              label={t("distance")}
              detail={t("distanceDetail")}
            />
            <Switch
              name="show_recently_active"
              defaultChecked={draft.showRecentlyActive}
              label={t("active")}
              detail={t("activeDetail")}
            />
          </div>
          <Fieldset
            legend={t("precision")}
            hint={t("precisionDetail")}
            error={errors.location_precision}
          >
            <div className="flex flex-wrap gap-2.5">
              {locationPrecisions.map((option) => (
                <ChoiceChip
                  key={option}
                  type="radio"
                  name="location_precision"
                  value={option}
                  defaultChecked={draft.locationPrecision === option}
                >
                  {v(option)}
                </ChoiceChip>
              ))}
            </div>
          </Fieldset>
          <div>
            <h2 className="type-title">{n("email")}</h2>
            <div className="mt-3 divide-y divide-line border-y border-line">
              <Switch
                name="discreet"
                defaultChecked={draft.discreet}
                label={n("discreet")}
                detail={n("discreetDetail")}
              />
              <Switch
                name="email_matches"
                defaultChecked={draft.emailMatches}
                label={n("matches")}
              />
              <Switch
                name="email_messages"
                defaultChecked={draft.emailMessages}
                label={n("messages")}
              />
            </div>
          </div>
        </div>
      )}
    </StepForm>
  );
}

const principles = ["real", "adult", "ask", "money", "kind", "private"] as const;
const agreements = [
  ["terms", "/legal/terms"],
  ["community", "/legal/community"],
  ["privacy", "/legal/privacy"],
] as const;

export function StandardsStep() {
  const t = useTranslations("onboarding");
  return (
    <StepForm step="standards" action={submitStandards} submit={t("finish")}>
      {(errors) => (
        <>
          <ol className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {principles.map((name) => (
              <li key={name} className="border-t border-line pt-4">
                <h2 className="type-title">{t(`standards.${name}.title`)}</h2>
                <p className="mt-1 text-ink-soft">{t(`standards.${name}.body`)}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 border-t border-line">
            {agreements.map(([name, href]) => (
              <ChoiceCard
                key={name}
                type="checkbox"
                name={name}
                error={errors[name]}
                title={
                  <span className="font-normal">
                    {t.rich(`consent.${name}`, {
                      link: (words) => (
                        <Link
                          href={href}
                          target="_blank"
                          className="underline decoration-ornament underline-offset-4"
                        >
                          {words}
                        </Link>
                      ),
                    })}
                  </span>
                }
              />
            ))}
            <ChoiceCard
              type="checkbox"
              name="news"
              title={<span className="font-normal">{t("consent.news")}</span>}
              className="border-b-0"
            />
          </div>
        </>
      )}
    </StepForm>
  );
}
