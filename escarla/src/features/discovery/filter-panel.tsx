"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { AgeRange } from "@/components/ui/age-range";
import { Button } from "@/components/ui/button";
import { ChoiceChip, Fieldset, Switch } from "@/components/ui/choice";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/field";
import { Link, useRouter } from "@/i18n/navigation";
import { useLanguageName } from "@/lib/language-name";
import { interestCategories, intentions, lifestyleKeys, lifestyleOptions, paces, spokenLanguages, type Interest, type InterestCategory } from "@/lib/vocabulary";
import { countFilters, type Filters } from "./filters";

/**
 * Narrows what is on screen. Each choice becomes part of the address, so it survives a refresh and
 * the back button undoes it. Nothing here is about money, looks or status.
 */
export function FilterPanel({ filters, regions, ages, mine, detailed, view }: {
  filters: Filters;
  regions: { key: string; name: string }[];
  /** The range the member set in their preferences. Filters stay inside it. */
  ages: [number, number];
  /** The member's own interests, offered first because they are the likeliest. */
  mine: Interest[];
  detailed: boolean;
  view: string;
}) {
  const t = useTranslations("discover.filters");
  const v = useTranslations("vocabulary");
  const p = useTranslations("profile.fields");
  const language = useLanguageName();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const count = countFilters(filters);

  const visit = (query: URLSearchParams) => {
    if (view !== "gallery") query.set("view", view);
    setOpen(false);
    start(() => router.push(query.size > 0 ? `/discover?${query}` : "/discover"));
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value !== "string" || value === "") continue;
      if (name === "from" && Number(value) === ages[0]) continue;
      if (name === "to" && Number(value) === ages[1]) continue;
      query.append(name, value === "on" ? "1" : value);
    }
    visit(query);
  };

  const chip = (interest: Interest) => (
    <ChoiceChip key={interest} name="interest" value={interest} defaultChecked={filters.interests.includes(interest)}>
      {v(`interest.${interest}`)}
    </ChoiceChip>
  );
  const clamp = (value: number) => Math.min(ages[1], Math.max(ages[0], value));

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={t("title")}
      description={t("body")}
      trigger={
        <Button variant="outline" size="sm" pending={pending} className="h-11">
          <SlidersHorizontal aria-hidden strokeWidth={1.5} />
          {t("open")}
          {count > 0 ? (
            <span className="figures-tabular ms-0.5 grid size-5 place-items-center rounded-full bg-accent text-[0.75rem] text-on-accent">
              <span aria-hidden>{count}</span>
              <span className="sr-only">{t("count", { count })}</span>
            </span>
          ) : null}
        </Button>
      }
    >
      <form onSubmit={onSubmit}>
        <div className="grid gap-9">
          <Fieldset legend={t("ages")}>
            <AgeRange
              names={["from", "to"]}
              labels={[p("ageFrom"), p("ageTo")]}
              defaultValue={[clamp(filters.from ?? ages[0]), clamp(filters.to ?? ages[1])]}
              minimum={ages[0]}
              maximum={ages[1]}
            />
          </Fieldset>
          {regions.length > 1 ? (
            <Field label={t("place")}>
              <Select name="place" defaultValue={filters.place ?? ""}>
                <option value="">{t("anywhere")}</option>
                {regions.map((region) => (
                  <option key={region.key} value={region.key}>{region.name}</option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Fieldset legend={t("interests")} hint={t("interestsHint")}>
            <div className="flex flex-wrap gap-2">{mine.map(chip)}</div>
            <details className="group mt-3" open={filters.interests.some((interest) => !mine.includes(interest))}>
              <summary className="inline-flex min-h-11 items-center underline decoration-ink/30 underline-offset-4 group-open:hidden">
                {t("more")}
              </summary>
              <div className="mt-4 grid gap-6">
                {(Object.keys(interestCategories) as InterestCategory[]).map((category) => (
                  <div key={category}>
                    <p className="type-caption mb-2 text-muted">{v(`interestCategory.${category}`)}</p>
                    <div className="flex flex-wrap gap-2">
                      {interestCategories[category].filter((interest) => !mine.includes(interest)).map(chip)}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </Fieldset>
          <Fieldset legend={t("show")}>
            <div className="divide-y divide-line border-y border-line">
              <Switch name="fit" label={t("fit")} defaultChecked={filters.fit} />
              <Switch name="recent" label={t("recent")} defaultChecked={filters.recent} />
            </div>
          </Fieldset>
          {detailed ? (
            <>
              <Fieldset legend={t("intentions")}>
                <div className="flex flex-wrap gap-2">
                  {intentions.map((intention) => (
                    <ChoiceChip key={intention} name="for" value={intention} defaultChecked={filters.intentions.includes(intention)}>
                      {v(`intention.${intention}`)}
                    </ChoiceChip>
                  ))}
                </div>
              </Fieldset>
              <Fieldset legend={t("pace")}>
                <div className="flex flex-wrap gap-2">
                  {paces.map((pace) => (
                    <ChoiceChip key={pace} name="pace" value={pace} defaultChecked={filters.pace.includes(pace)}>
                      {v(`pace.${pace}`)}
                    </ChoiceChip>
                  ))}
                </div>
              </Fieldset>
              <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
                <Field label={t("languages")}>
                  <Select name="speaks" defaultValue={filters.languages[0] ?? ""}>
                    <option value="">{t("any")}</option>
                    {spokenLanguages.map((code) => (
                      <option key={code} value={code}>{language(code)}</option>
                    ))}
                  </Select>
                </Field>
                {lifestyleKeys.map((key) => (
                  <Field key={key} label={v(`lifestyle.${key}`)}>
                    <Select name={key} defaultValue={filters.lifestyle[key] ?? ""}>
                      <option value="">{t("any")}</option>
                      {lifestyleOptions[key].map((option) => (
                        <option key={option} value={option}>{v(`lifestyleOption.${key}.${option}` as "lifestyleOption.rhythm.early")}</option>
                      ))}
                    </Select>
                  </Field>
                ))}
              </div>
            </>
          ) : (
            <p className="type-small border-t border-line pt-5 text-muted">
              {t("locked")}{" "}
              <Link href="/settings/membership" className="text-ink underline underline-offset-4">{t("lockedAction")}</Link>
            </p>
          )}
        </div>
        <div className="sticky bottom-[calc(-1*max(1.5rem,env(safe-area-inset-bottom)))] -mx-5 mt-8 flex items-center justify-between gap-6 border-t border-line bg-raised px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:-bottom-9 sm:-mx-9 sm:px-9 sm:pb-7">
          <Button variant="quiet" onClick={() => visit(new URLSearchParams())}>{t("clear")}</Button>
          <Button type="submit">{t("apply")}</Button>
        </div>
      </form>
      <Link href="/profile/edit/identity" className="type-small mt-5 inline-flex min-h-11 items-center text-muted underline underline-offset-4 hover:text-ink">
        {t("preferences")}
      </Link>
    </Dialog>
  );
}
