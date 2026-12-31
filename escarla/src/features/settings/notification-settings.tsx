"use client";

import { useTranslations } from "next-intl";
import { Switch } from "@/components/ui/choice";
import { saveNotifications } from "./actions";
import { Part, rows } from "./part";
import { useAutosave } from "./use-autosave";

export type NotificationValues = {
  discreet: boolean;
  email_matches: boolean;
  email_messages: boolean;
  email_likes: boolean;
  email_news: boolean;
};

export function NotificationSettings({ initial }: { initial: NotificationValues }) {
  const t = useTranslations("settings.notifications");
  const { values, change } = useAutosave(initial, saveNotifications);
  const toggle = (name: keyof NotificationValues) => ({
    checked: values[name],
    onChange: (event: { target: { checked: boolean } }) => void change({ [name]: event.target.checked }),
  });
  return (
    <Part title={t("email")} body={t("always")}>
      <div className={rows}>
        <Switch label={t("discreet")} detail={t("discreetDetail")} {...toggle("discreet")} />
        <Switch label={t("matches")} {...toggle("email_matches")} />
        <Switch label={t("messages")} {...toggle("email_messages")} />
        <Switch label={t("likes")} {...toggle("email_likes")} />
        <Switch label={t("news")} {...toggle("email_news")} />
      </div>
    </Part>
  );
}
