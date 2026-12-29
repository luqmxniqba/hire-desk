"use client";

import { X } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { AgeRange } from "@/components/ui/age-range";
import { ChoiceCard, ChoiceChip, Fieldset } from "@/components/ui/choice";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { localeDetails } from "@/i18n/config";
import { cn } from "@/lib/cn";
import { useLanguageName } from "@/lib/language-name";
import {
  audienceFields, audiences, genders, intentions, interestCategories, lifestyleKeys, lifestyleOptions, limits, paces, prompts,
  spokenLanguages, tones, toneSurface, type Audience, type AudienceField, type Gender, type Intention, type Interest,
  type InterestCategory, type Lifestyle, type Pace, type Prompt, type SpokenLanguage, type Tone,
} from "@/lib/vocabulary";

/**
 * The questions themselves, shared by onboarding and the profile editor. Each group is a set of
 * ordinary form controls: whatever wraps it decides how they are saved.
 */
type Errors = Record<string, string>;

export function AboutFields({ value, errors }: {
  value: { displayName: string; pronouns: string; birthDate: string | null; birthDateLocked: boolean };
  errors: Errors;
}) {
  const t = useTranslations("profile.fields");
  const locale = useLocale();
  const [year, month, day] = value.birthDate?.split("-").map(Number) ?? [];
  const months = Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(localeDetails[locale].intl, { month: "long", timeZone: "UTC" }).format(Date.UTC(2020, index, 1)),
  );
  return (
    <div className="grid gap-9">
      <Field label={t("displayName")} hint={t("displayNameHint")} error={errors.display_name}>
        <Input name="display_name" defaultValue={value.displayName} maxLength={limits.displayName.max} autoComplete="given-name" required />
      </Field>
      {value.birthDateLocked ? (
        <p className="type-small text-muted">{t("birthLocked")}</p>
      ) : (
        <Fieldset legend={t("birthDate")} error={errors.birth_date ?? errors.birth_day ?? errors.birth_month ?? errors.birth_year}>
          <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_6rem] gap-5">
            <Field label={t("birthDay")}>
              <Input name="birth_day" inputMode="numeric" pattern="[0-9]*" maxLength={2} autoComplete="bday-day" defaultValue={day} required />
            </Field>
            <Field label={t("birthMonth")}>
              <Select name="birth_month" autoComplete="bday-month" defaultValue={month ?? ""} required>
                <option value="" disabled hidden />
                {months.map((name, index) => (
                  <option key={name} value={index + 1}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("birthYear")}>
              <Input name="birth_year" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="bday-year" defaultValue={year} required />
            </Field>
          </div>
        </Fieldset>
      )}
      <Field label={t("pronouns")} optional error={errors.pronouns}>
        <Input name="pronouns" defaultValue={value.pronouns} maxLength={24} autoComplete="off" />
      </Field>
    </div>
  );
}

export function IdentityFields({ value, errors }: {
  value: { gender: Gender | null; genderDetail: string; seeking: Gender[]; ageMin: number; ageMax: number };
  errors: Errors;
}) {
  const t = useTranslations("profile.fields");
  const v = useTranslations("vocabulary");
  const [gender, setGender] = useState(value.gender);
  return (
    <div className="grid gap-10">
      <Fieldset legend={t("gender")} error={errors.gender}>
        <div className="flex flex-wrap gap-2.5">
          {genders.map((option) => (
            <ChoiceChip key={option} type="radio" name="gender" value={option} defaultChecked={value.gender === option} onChange={() => setGender(option)}>
              {v(`gender.${option}`)}
            </ChoiceChip>
          ))}
        </div>
        {gender === "self_described" ? (
          <Field label={t("genderDetail")} error={errors.gender_detail} className="mt-6 animate-rise-in">
            <Input name="gender_detail" defaultValue={value.genderDetail} maxLength={40} autoComplete="off" />
          </Field>
        ) : null}
      </Fieldset>
      <Fieldset legend={t("seeking")} error={errors.seeking}>
        <div className="flex flex-wrap gap-2.5">
          {genders.map((option) => (
            <ChoiceChip key={option} name="seeking[]" value={option} defaultChecked={value.seeking.includes(option)} className="h-auto py-2 leading-snug">
              {v(`seeking.${option}`)}
            </ChoiceChip>
          ))}
        </div>
      </Fieldset>
      <Fieldset legend={t("ages")} error={errors.age_min ?? errors.age_max}>
        <AgeRange names={["age_min", "age_max"]} labels={[t("ageFrom"), t("ageTo")]} defaultValue={[value.ageMin, value.ageMax]} />
      </Fieldset>
    </div>
  );
}

/** Lets somebody choose up to a number of things, then rests the others rather than refusing later. */
function useUpTo<T extends string>(initial: readonly T[], limit: number) {
  const [chosen, setChosen] = useState<readonly T[]>(initial);
  const toggle = (option: T, on: boolean) =>
    setChosen((current) => (on ? [...current, option] : current.filter((other) => other !== option)));
  return { chosen, full: chosen.length >= limit, toggle };
}

export function IntentionFields({ value, errors }: { value: { intentions: Intention[]; pace: Pace | null }; errors: Errors }) {
  const t = useTranslations("profile.fields");
  const v = useTranslations("vocabulary");
  const { chosen, full, toggle } = useUpTo(value.intentions, limits.intentions);
  return (
    <div className="grid gap-10">
      <Fieldset legend={t("intentions")} hint={t("intentionsHint")} error={errors.intentions}>
        <div className="border-t border-line">
          {intentions.map((option) => (
            <ChoiceCard
              key={option}
              type="checkbox"
              name="intentions[]"
              value={option}
              checked={chosen.includes(option)}
              disabled={full && !chosen.includes(option)}
              onChange={(event) => toggle(option, event.target.checked)}
              title={v(`intention.${option}`)}
              detail={v(`intentionDetail.${option}`)}
            />
          ))}
        </div>
      </Fieldset>
      <Fieldset legend={t("pace")} error={errors.pace}>
        <div className="border-t border-line">
          {paces.map((option) => (
            <ChoiceCard
              key={option}
              name="pace"
              value={option}
              defaultChecked={value.pace === option}
              title={v(`pace.${option}`)}
              detail={v(`paceDetail.${option}`)}
            />
          ))}
        </div>
      </Fieldset>
    </div>
  );
}

const distances = [10, 25, 50, 100, 200] as const;

export function DistanceField({ value, unit, error }: { value: number | null; unit: "miles" | "kilometres"; error?: string }) {
  const t = useTranslations("profile.fields");
  const format = useFormatter();
  const locale = useLocale();
  const label = (miles: number) =>
    unit === "miles"
      ? new Intl.NumberFormat(localeDetails[locale].intl, { style: "unit", unit: "mile", unitDisplay: "long" }).format(miles)
      : format.number(Math.round((miles * 1.609) / 5) * 5, { style: "unit", unit: "kilometer" });
  return (
    <Fieldset legend={t("distance")} error={error}>
      <div className="flex flex-wrap gap-2.5">
        {distances.map((miles) => (
          <ChoiceChip key={miles} type="radio" name="distance_miles" value={miles} defaultChecked={value === miles}>
            {t("within", { distance: label(miles) })}
          </ChoiceChip>
        ))}
        <ChoiceChip type="radio" name="distance_miles" value="" defaultChecked={value === null}>
          {t("anywhere")}
        </ChoiceChip>
      </div>
    </Fieldset>
  );
}

/** Chosen languages as removable chips, and the platform's own list for adding another. */
export function LanguageField({ name = "languages[]", value, error, label }: {
  name?: string;
  value: SpokenLanguage[];
  error?: string;
  label?: string;
}) {
  const t = useTranslations("profile.fields");
  const languageName = useLanguageName();
  const locale = useLocale();
  const [chosen, setChosen] = useState<readonly SpokenLanguage[]>(value);
  const rest = spokenLanguages
    .filter((code) => !chosen.includes(code))
    .map((code) => ({ code, name: languageName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  return (
    <Fieldset legend={label ?? t("languages")} error={error}>
      {chosen.length > 0 ? (
        <ul className="mb-3 flex flex-wrap gap-2.5">
          {chosen.map((code) => (
            <li key={code} className="inline-flex min-h-11 items-center gap-1 rounded-sm bg-accent ps-4 text-[0.9375rem] text-on-accent">
              <input type="hidden" name={name} value={code} />
              {languageName(code)}
              <button
                type="button"
                className="grid size-11 place-items-center"
                aria-label={t("languageRemove", { language: languageName(code) })}
                onClick={() => setChosen((current) => current.filter((other) => other !== code))}
              >
                <X className="size-4" strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {chosen.length < limits.languages ? (
        <Select
          aria-label={t("languageAdd")}
          value=""
          onChange={(event) => setChosen((current) => [...current, event.target.value as SpokenLanguage])}
          className="max-w-72"
        >
          <option value="" disabled>
            {t("languageAdd")}
          </option>
          {rest.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
      ) : null}
    </Fieldset>
  );
}

export type AreaOption = { id: string; name: string; region: string };

export function PlaceFields({ value, areas, unit, errors }: {
  value: { areaId: string | null; languages: SpokenLanguage[]; distance: number | null };
  areas: AreaOption[];
  unit: "miles" | "kilometres";
  errors: Errors;
}) {
  const t = useTranslations("profile.fields");
  const regions = [...new Set(areas.map((area) => area.region))];
  return (
    <div className="grid gap-10">
      <Field label={t("area")} error={errors.area_id}>
        <Select name="area_id" defaultValue={value.areaId ?? ""} required>
          <option value="" disabled hidden>
            {t("areaChoose")}
          </option>
          {regions.map((region) => (
            <optgroup key={region} label={region}>
              {areas
                .filter((area) => area.region === region)
                .map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <DistanceField value={value.distance} unit={unit} error={errors.distance_miles} />
      <LanguageField value={value.languages} error={errors.languages} />
    </div>
  );
}

export function InterestFields({ value, errors }: { value: { interests: Interest[]; lifestyle: Lifestyle }; errors: Errors }) {
  const t = useTranslations("profile.fields");
  const c = useTranslations("common");
  const v = useTranslations("vocabulary");
  const { chosen, full, toggle } = useUpTo(value.interests, limits.interests);
  return (
    <div className="grid gap-12">
      <Fieldset legend={t("interests")} hint={t("interestsHint")} error={errors.interests}>
        <p aria-live="polite" className="type-small figures-tabular sticky top-0 z-10 -mx-1 bg-canvas px-1 py-2.5 text-ornament-text">
          {c("chosen", { count: chosen.length, limit: limits.interests })}
        </p>
        <div className="grid gap-8">
          {(Object.keys(interestCategories) as InterestCategory[]).map((category) => (
            <div key={category}>
              <h3 className="type-title">{v(`interestCategory.${category}`)}</h3>
              <div className="mt-3 flex flex-wrap gap-2.5">
                {interestCategories[category].map((option) => (
                  <ChoiceChip
                    key={option}
                    name="interests[]"
                    value={option}
                    checked={chosen.includes(option)}
                    disabled={full && !chosen.includes(option)}
                    onChange={(event) => toggle(option, event.target.checked)}
                  >
                    {v(`interest.${option}`)}
                  </ChoiceChip>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Fieldset>
      <LifestyleFields value={value.lifestyle} errors={errors} />
    </div>
  );
}

export function LifestyleFields({ value, errors }: { value: Lifestyle; errors: Errors }) {
  const t = useTranslations("profile.fields");
  const v = useTranslations("vocabulary");
  return (
    <section>
      <h3 className="type-title">{t("lifestyle")}</h3>
      <p className="type-small mt-1 text-muted">{t("lifestyleHint")}</p>
      <div className="mt-6 grid gap-7">
        {lifestyleKeys.map((key) => (
          <Fieldset key={key} legend={v(`lifestyle.${key}`)} error={errors[key]}>
            <div className="flex flex-wrap gap-2.5">
              {lifestyleOptions[key].map((option) => (
                <ChoiceChip key={option} type="radio" name={key} value={option} defaultChecked={value[key] === option}>
                  {v(`lifestyleOption.${key}.${option}` as "lifestyleOption.rhythm.early")}
                </ChoiceChip>
              ))}
              <ChoiceChip type="radio" name={key} value="" defaultChecked={!value[key]}>
                {t("notSaid")}
              </ChoiceChip>
            </div>
          </Fieldset>
        ))}
      </div>
    </section>
  );
}

export function PromptFields({ value, limit, errors }: { value: { prompt: Prompt; answer: string }[]; limit: number; errors: Errors }) {
  const t = useTranslations("profile.fields");
  const v = useTranslations("vocabulary.prompt");
  const base = useId();
  const [rows, setRows] = useState(() =>
    (value.length > 0 ? value : [{ prompt: "" as const, answer: "" }]).map((row, index) => ({ ...row, key: `${base}${index}` })),
  );
  const used = new Set(rows.map((row) => row.prompt));
  return (
    <div className="grid gap-9">
      {rows.map((row) => (
        <div key={row.key} className="grid gap-4 border-s-2 border-line ps-5">
          <div className="flex items-end gap-3">
            <Field label={t("prompt")} hint={rows.length === 1 ? t("promptHint") : undefined} className="grow">
              <Select
                name="prompt[]"
                value={row.prompt}
                onChange={(event) =>
                  setRows((current) =>
                    current.map((other) => (other.key === row.key ? { ...other, prompt: event.target.value as Prompt } : other)),
                  )
                }
              >
                <option value="" />
                {prompts
                  .filter((option) => option === row.prompt || !used.has(option))
                  .map((option) => (
                    <option key={option} value={option}>
                      {v(option)}
                    </option>
                  ))}
              </Select>
            </Field>
            {rows.length > 1 ? (
              <button
                type="button"
                className="grid size-11 shrink-0 place-items-center text-muted hover:text-ink"
                aria-label={t("promptRemove")}
                onClick={() => setRows((current) => current.filter((other) => other.key !== row.key))}
              >
                <X className="size-5" strokeWidth={1.5} />
              </button>
            ) : null}
          </div>
          {row.prompt ? (
            <Field label={t("promptAnswer")} error={errors[`answer_${row.prompt}`]}>
              <Textarea name={`answer_${row.prompt}`} defaultValue={row.answer} limit={limits.prompt} className="min-h-16" />
            </Field>
          ) : null}
        </div>
      ))}
      <div>
        {rows.length < limit && rows.every((row) => row.prompt) ? (
          <button
            type="button"
            className="inline-flex min-h-11 items-center underline decoration-ornament underline-offset-[0.35em]"
            onClick={() => setRows((current) => [...current, { prompt: "", answer: "", key: `${base}${Date.now()}` }])}
          >
            {t("promptAdd")}
          </button>
        ) : null}
        <p className="type-caption mt-1 text-muted">{t("promptLimit", { count: limit })}</p>
      </div>
    </div>
  );
}

/** Who may read each optional part of a profile. */
export function VisibilityFields({ value, errors }: { value: Partial<Record<AudienceField, Audience>>; errors: Errors }) {
  const v = useTranslations("vocabulary");
  return (
    <div className="divide-y divide-line border-y border-line">
      {audienceFields.map((field) => (
        <Fieldset key={field} legend={v(`audienceField.${field}`)} error={errors[field]} className="py-5">
          <div className="flex flex-wrap gap-2.5">
            {audiences.map((option) => (
              <ChoiceChip key={option} type="radio" name={field} value={option} defaultChecked={(value[field] ?? "everyone") === option}>
                {v(`audience.${option}`)}
              </ChoiceChip>
            ))}
          </div>
        </Fieldset>
      ))}
    </div>
  );
}

export function ToneField({ value, locked }: { value: Tone; locked: boolean }) {
  const t = useTranslations("profile.fields");
  const v = useTranslations("vocabulary.tone");
  return (
    <Fieldset legend={t("tone")} hint={locked ? t("toneLocked") : undefined}>
      <div className="grid grid-cols-3 gap-3">
        {tones.map((tone) => (
          <label
            key={tone}
            data-tone={toneSurface[tone]}
            className={cn(
              "relative grid aspect-4/5 cursor-pointer content-end border border-line-strong bg-canvas p-4 transition-shadow",
              "has-checked:ring-2 has-checked:ring-burgundy has-checked:ring-offset-3 has-checked:ring-offset-ivory",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-6 has-focus-visible:outline-burgundy",
              "has-disabled:cursor-not-allowed has-disabled:opacity-60",
            )}
          >
            <input type="radio" name="tone" value={tone} defaultChecked={value === tone} disabled={locked && tone !== "ivory"} className="sr-only" />
            <span className="font-display text-[1.5rem] leading-none">{v(tone)}</span>
          </label>
        ))}
      </div>
    </Fieldset>
  );
}
