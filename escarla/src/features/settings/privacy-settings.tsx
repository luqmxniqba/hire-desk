"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import { ChoiceChip, Fieldset, Switch } from "@/components/ui/choice";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { useFormat } from "@/i18n/format";
import { Link, useRouter } from "@/i18n/navigation";
import { locationPrecisions, messageRetention, type LocationPrecision } from "@/lib/vocabulary";
import { savePrivacy, unblock } from "./actions";
import { Part, rows } from "./part";
import { useAutosave } from "./use-autosave";

export type PrivacyValues = {
  discoverable: boolean;
  incognito: boolean;
  location_precision: LocationPrecision;
  show_distance: boolean;
  show_recently_active: boolean;
  read_receipts: boolean;
  typing_indicators: boolean;
  personalised_ranking: boolean;
  writing_assistance: boolean;
  message_retention_days: number | null;
};

export function PrivacySettings({ initial, incognito, expiry }: { initial: PrivacyValues; incognito: boolean; expiry: boolean }) {
  const t = useTranslations("settings.privacy");
  const v = useTranslations("vocabulary.precision");
  const { values, change } = useAutosave(initial, savePrivacy);
  const toggle = (name: keyof PrivacyValues) => ({
    checked: values[name] as boolean,
    onChange: (event: { target: { checked: boolean } }) => void change({ [name]: event.target.checked }),
  });
  const upgrade = (words: string) => (
    <Link href="/settings/membership" className="underline decoration-ink/30 underline-offset-4 hover:decoration-ink">{words}</Link>
  );
  return (
    <>
      <Part title={t("who")}>
        <div className={rows}>
          <Switch label={t("discoverable")} detail={t("discoverableDetail")} {...toggle("discoverable")} disabled={values.incognito} />
          <div>
            <Switch label={t("incognito")} detail={t("incognitoDetail")} {...toggle("incognito")} disabled={!incognito && !values.incognito} />
            {incognito ? null : <p className="type-small -mt-1 max-w-prose pb-4">{upgrade(t("incognitoLocked"))}</p>}
          </div>
        </div>
      </Part>
      <Part title={t("sees")}>
        <Fieldset legend={t("precision")} hint={t("precisionDetail")}>
          <div className="flex flex-wrap gap-2.5">
            {locationPrecisions.map((option) => (
              <ChoiceChip
                key={option}
                type="radio"
                name="location_precision"
                checked={values.location_precision === option}
                onChange={() => void change({ location_precision: option })}
              >
                {v(option)}
              </ChoiceChip>
            ))}
          </div>
        </Fieldset>
        <div className={`mt-8 ${rows}`}>
          <Switch label={t("distance")} detail={t("distanceDetail")} {...toggle("show_distance")} />
          <Switch label={t("active")} detail={t("activeDetail")} {...toggle("show_recently_active")} />
        </div>
      </Part>
      <Part title={t("conversations")}>
        <div className={rows}>
          <Switch label={t("receipts")} detail={t("receiptsDetail")} {...toggle("read_receipts")} />
          <Switch label={t("typing")} detail={t("typingDetail")} {...toggle("typing_indicators")} />
        </div>
        <Fieldset legend={t("retention")} hint={t("retentionDetail")} className="mt-8">
          <div className="flex flex-wrap gap-2.5">
            {[null, ...messageRetention].map((days) => (
              <ChoiceChip
                key={days ?? "keep"}
                type="radio"
                name="message_retention"
                checked={values.message_retention_days === days}
                disabled={!expiry && days !== null}
                onChange={() => void change({ message_retention_days: days })}
              >
                {days === null ? t("retentionKeep") : t("retentionDays", { days })}
              </ChoiceChip>
            ))}
          </div>
          {expiry ? null : <p className="type-small mt-4 max-w-prose">{upgrade(t("retentionLocked"))}</p>}
        </Fieldset>
      </Part>
      <Part title={t("help")}>
        <div className={rows}>
          <Switch label={t("ranking")} detail={t("rankingDetail")} {...toggle("personalised_ranking")} />
          <Switch label={t("assistance")} detail={t("assistanceDetail")} {...toggle("writing_assistance")} />
        </div>
      </Part>
    </>
  );
}

export function Blocked({ people }: { people: { id: string; name: string; at: string }[] }) {
  const t = useTranslations("settings.privacy");
  const format = useFormat();
  const router = useRouter();
  const show = useToast();
  const chosen = useRef("");
  const { run, pending } = useAction(unblock, {
    toast: true,
    onSuccess: () => {
      show(t("unblocked", { name: chosen.current }));
      router.refresh();
    },
  });
  return (
    <Part id="blocked" title={t("blocked")} body={people.length > 0 ? t("blockedBody") : t("blockedNone")}>
      {people.length > 0 ? (
        <ul className={rows}>
          {people.map((person) => (
            <li key={person.id} className="flex min-h-16 items-center justify-between gap-6 py-3">
              <span>
                <span className="block font-medium">{person.name}</span>
                <span className="type-small text-muted">{t("blockedOn", { date: format.dateTime(new Date(person.at), "day") })}</span>
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => {
                  chosen.current = person.name;
                  run({ person: person.id });
                }}
              >
                {t("unblock")}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </Part>
  );
}
