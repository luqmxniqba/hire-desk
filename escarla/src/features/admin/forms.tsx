"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/ui/use-action";
import type { ActionResult } from "@/lib/result";

export type StaffAction<T> = (input?: FormData | Record<string, unknown>) => Promise<ActionResult<T>>;
type ButtonProps = Pick<ComponentProps<typeof Button>, "variant" | "size" | "className">;

const Errors = createContext<Record<string, string>>({});

/**
 * Every consequential action is a short form in a dialog: what will happen, a reason where one is
 * owed, and a button that names the thing it does.
 */
export function StaffDialog<T>({
  label, title, description, action, values = {}, confirm, tone = "primary", done, goTo, variant = "outline", size = "sm", className, children,
}: ButtonProps & {
  label: ReactNode;
  title: string;
  description?: ReactNode;
  action: StaffAction<T>;
  values?: Record<string, string>;
  confirm: string;
  tone?: "primary" | "danger";
  /** Said once it has worked. */
  done: string;
  goTo?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const { onSubmit, pending, error, fields, reset } = useAction(action, {
    onSuccess: () => {
      setOpen(false);
      toast(done);
      if (goTo) router.push(goTo);
      router.refresh();
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
      trigger={
        <Button variant={variant} size={size} className={className}>
          {label}
        </Button>
      }
      title={title}
      description={description}
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-6">
        {Object.entries(values).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Errors value={fields}>{children}</Errors>
        <FormError error={error} fields={fields} />
        <Button type="submit" variant={tone} pending={pending} className="justify-self-start">
          {confirm}
        </Button>
      </form>
    </Dialog>
  );
}

/** Problems with one field are said beside it; anything else is said here. */
export function FormError({ error, fields }: { error: string | null; fields: Record<string, string> }) {
  if (!error || Object.keys(fields).length > 0) return null;
  return (
    <p role="alert" className="type-small text-danger">
      {error}
    </p>
  );
}

export function ReasonField({ name = "reason", label = "Reason", hint = "Kept in the audit log." }: { name?: string; label?: string; hint?: string }) {
  const errors = use(Errors);
  return (
    <Field label={label} hint={hint} error={errors[name]}>
      <Textarea name={name} limit={1000} />
    </Field>
  );
}

export function TextField({ name, label, hint, long, limit, optional, ...props }: ComponentProps<"input"> & { name: string; label: string; hint?: string; long?: boolean; limit?: number; optional?: boolean }) {
  const errors = use(Errors);
  return (
    <Field label={label} hint={hint} error={errors[name]} optional={optional}>
      {long ? <Textarea name={name} limit={limit} defaultValue={props.defaultValue} placeholder={props.placeholder} /> : <Input name={name} maxLength={limit} {...props} />}
    </Field>
  );
}

export function ChoiceField({
  name, label, hint, options, defaultValue, value, onChange, empty,
}: {
  name: string;
  label: string;
  hint?: string;
  options: readonly (readonly [string, string])[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  /** Shown first, when nothing should be chosen on the reader's behalf. */
  empty?: string;
}) {
  const errors = use(Errors);
  return (
    <Field label={label} hint={hint} error={errors[name]}>
      <Select name={name} value={value} defaultValue={value === undefined ? (defaultValue ?? "") : undefined} onChange={onChange ? (event) => onChange(event.target.value) : undefined}>
        {empty === undefined ? null : <option value="">{empty}</option>}
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function TickField({ name, label, defaultChecked }: { name: string; label: ReactNode; defaultChecked?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1">
      <input type="checkbox" name={name} value="yes" defaultChecked={defaultChecked} className="mt-1 size-4 shrink-0 accent-[var(--accent)]" />
      <span>{label}</span>
    </label>
  );
}

/** One click, no questions: for things that can be undone or repeated. */
export function StaffButton<T>({
  action, values, done, children, ...style
}: ButtonProps & { action: StaffAction<T>; values?: Record<string, string>; done?: string; children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const { run, pending } = useAction(action, {
    toast: true,
    onSuccess: () => {
      if (done) toast(done);
      router.refresh();
    },
  });
  return (
    <Button variant="outline" size="sm" {...style} pending={pending} onClick={() => run(values)}>
      {children}
    </Button>
  );
}
