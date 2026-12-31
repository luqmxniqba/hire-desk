"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, PasswordInput } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { TimeAgo } from "@/components/ui/time-ago";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import { CodeInput } from "@/features/auth/code-input";
import { useRouter } from "@/i18n/navigation";
import { copyText } from "@/lib/plain-http";
import {
  beginTwoStep, changePassword, confirmTwoStep, endDevice, endOtherDevices, removeTwoStep, renewRecoveryCodes,
} from "./actions";
import { Part, rows } from "./part";
import { PasswordCheck } from "./password-field";

const refused = (error: string | null, fields: Record<string, string>) =>
  error && Object.keys(fields).length === 0 ? <Notice tone="danger" role="alert">{error}</Notice> : null;

export function ChangePassword({ demo }: { demo: string | null }) {
  const t = useTranslations("settings.security.password");
  const show = useToast();
  const [round, setRound] = useState(0);
  const { onSubmit, pending, error, fields } = useAction(changePassword, {
    onSuccess: () => {
      show(t("done"));
      setRound((current) => current + 1);
    },
  });
  return (
    <Part title={t("title")}>
      <form key={round} onSubmit={onSubmit} noValidate className="grid max-w-md gap-6">
        {refused(error, fields)}
        <PasswordCheck name="current" label={t("current")} error={fields.current} demo={demo} />
        <Field label={t("next")} hint={t("nextHint")} error={fields.password}>
          <PasswordInput name="password" autoComplete="new-password" required />
        </Field>
        <Button type="submit" pending={pending} className="justify-self-start">{t("submit")}</Button>
      </form>
    </Part>
  );
}

type Stage = { at: "password" } | { at: "scan"; picture: string; secret: string } | { at: "codes"; codes: string[] };

export function TwoStep({ on, codesLeft, demo, staff }: { on: boolean; codesLeft: number; demo: string | null; staff: boolean }) {
  const t = useTranslations("settings.security.twoStep");
  const s = useTranslations("settings.security");
  const router = useRouter();
  const show = useToast();
  const [dialog, setDialog] = useState<"set-up" | "remove" | "codes" | null>(null);
  const close = () => {
    setDialog(null);
    router.refresh();
  };
  return (
    <Part title={t("title")} body={t("body")} aside={<span className="type-small whitespace-nowrap text-muted">{on ? t("on") : t("off")}</span>}>
      {staff && !on ? <Notice tone="caution" className="mb-6">{s("staff")}</Notice> : null}
      {on ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <Button variant="outline" onClick={() => setDialog("codes")}>{t("codesNew")}</Button>
          <Button variant="quiet" onClick={() => setDialog("remove")}>{t("remove")}</Button>
          <p className="type-small w-full text-muted">{t("codesLeft", { count: codesLeft })}</p>
        </div>
      ) : (
        <Button onClick={() => setDialog("set-up")}>{t("setUp")}</Button>
      )}
      {dialog === "set-up" ? <SetUp demo={demo} onClose={close} /> : null}
      {dialog === "codes" ? <NewCodes demo={demo} onClose={close} /> : null}
      {dialog === "remove" ? (
        <Remove
          demo={demo}
          onClose={(removed) => {
            if (removed) show(t("removed"));
            close();
          }}
        />
      ) : null}
    </Part>
  );
}

/**
 * For staff, who are sent here from Administration and may have no settings of their own. The page
 * is drawn again the moment the code is accepted, with the recovery codes still on screen, so this
 * stays where it is until they have been put away.
 */
export function StaffTwoStep({ on }: { on: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const leave = () => router.push("/admin");
  return (
    <>
      <Button size="lg" onClick={on ? leave : () => setOpen(true)}>
        {on ? t("common.actions.continue") : t("settings.security.twoStep.setUp")}
      </Button>
      {open ? (
        <SetUp
          demo={null}
          onClose={() => {
            setOpen(false);
            leave();
          }}
        />
      ) : null}
    </>
  );
}

function SetUp({ demo, onClose }: { demo: string | null; onClose: () => void }) {
  const t = useTranslations("settings.security.twoStep");
  const [stage, setStage] = useState<Stage>({ at: "password" });
  const begin = useAction(beginTwoStep, { onSuccess: (data) => setStage({ at: "scan", ...data }) });
  const confirm = useAction(confirmTwoStep, { onSuccess: ({ codes }) => setStage({ at: "codes", codes }) });
  const title = stage.at === "codes" ? t("codesTitle") : stage.at === "scan" ? t("scan") : t("setUp");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={title} description={stage.at === "scan" ? t("scanBody") : undefined}>
      {stage.at === "password" ? (
        <form onSubmit={begin.onSubmit} noValidate className="grid gap-6">
          <PasswordCheck label={t("password")} error={begin.fields.password ?? begin.error ?? undefined} demo={demo} autoFocus />
          <Button type="submit" width="full" pending={begin.pending}>{t("setUp")}</Button>
        </form>
      ) : stage.at === "scan" ? (
        <form onSubmit={confirm.onSubmit} noValidate className="grid gap-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={stage.picture} alt="" className="mx-auto size-48 border border-line bg-white p-2" />
          <div className="text-center">
            <p className="type-small text-muted">{t("manual")}</p>
            <p className="mt-1 font-mono text-[0.9375rem] tracking-wide break-all select-all">{stage.secret.replace(/(.{4})/g, "$1 ").trim()}</p>
          </div>
          <Field label={t("code")} error={confirm.fields.code ?? confirm.error ?? undefined}>
            <CodeInput name="code" />
          </Field>
          <Button type="submit" width="full" pending={confirm.pending}>{t("confirm")}</Button>
        </form>
      ) : (
        <Codes codes={stage.codes} onDone={onClose} />
      )}
    </Dialog>
  );
}

function NewCodes({ demo, onClose }: { demo: string | null; onClose: () => void }) {
  const t = useTranslations("settings.security.twoStep");
  const [codes, setCodes] = useState<string[] | null>(null);
  const { onSubmit, pending, error, fields } = useAction(renewRecoveryCodes, { onSuccess: (data) => setCodes(data.codes) });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={codes ? t("codesTitle") : t("codesNew")}>
      {codes ? (
        <Codes codes={codes} onDone={onClose} />
      ) : (
        <form onSubmit={onSubmit} noValidate className="grid gap-6">
          <PasswordCheck label={t("password")} error={fields.password ?? error ?? undefined} demo={demo} autoFocus />
          <Button type="submit" width="full" pending={pending}>{t("codesNew")}</Button>
        </form>
      )}
    </Dialog>
  );
}

function Codes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations("settings.security.twoStep");
  const c = useTranslations("common.actions");
  const show = useToast();
  return (
    <div className="grid gap-6">
      <p className="text-ink-soft">{t("codesBody")}</p>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2 border-y border-line py-5 font-mono text-[1.0625rem]">
        {codes.map((code) => <li key={code} className="select-all">{code}</li>)}
      </ul>
      <div className="flex flex-wrap gap-4">
        <Button onClick={onDone}>{t("codesSaved")}</Button>
        <Button variant="outline" onClick={async () => { if (await copyText(codes.join("\n"))) show(c("copied")); }}>
          {c("copy")}
        </Button>
      </div>
    </div>
  );
}

function Remove({ demo, onClose }: { demo: string | null; onClose: (removed: boolean) => void }) {
  const t = useTranslations("settings.security.twoStep");
  const s = useTranslations("settings.account.email");
  const { onSubmit, pending, error, fields } = useAction(removeTwoStep, { onSuccess: () => onClose(true) });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose(false)} title={t("removeTitle")} description={t("removeBody")}>
      <form onSubmit={onSubmit} noValidate className="grid gap-6">
        <PasswordCheck label={s("password")} error={fields.password ?? error ?? undefined} demo={demo} autoFocus />
        <Button type="submit" variant="danger" width="full" pending={pending}>{t("remove")}</Button>
      </form>
    </Dialog>
  );
}

export function Devices({ devices }: { devices: { id: string; name: string; seen: string; current: boolean }[] }) {
  const t = useTranslations("settings.security.devices");
  const router = useRouter();
  const show = useToast();
  const one = useAction(endDevice, { toast: true, onSuccess: () => { show(t("ended")); router.refresh(); } });
  const others = useAction(endOtherDevices, { toast: true, onSuccess: () => { show(t("endedOthers")); router.refresh(); } });
  return (
    <Part title={t("title")} body={t("body")}>
      <ul className={rows}>
        {devices.map((device) => (
          <li key={device.id} className="flex min-h-18 items-center justify-between gap-6 py-3">
            <span>
              <span className="block font-medium">{device.name}</span>
              <span className="type-small text-muted">
                {device.current ? t("current") : t.rich("seen", { when: () => <TimeAgo at={device.seen} /> })}
              </span>
            </span>
            {device.current ? null : (
              <Button variant="outline" size="sm" disabled={one.pending} onClick={() => one.run({ session: device.id })}>{t("end")}</Button>
            )}
          </li>
        ))}
      </ul>
      {devices.length > 1 ? (
        <Button variant="quiet" className="mt-4" pending={others.pending} onClick={() => others.run({})}>{t("endOthers")}</Button>
      ) : null}
    </Part>
  );
}
