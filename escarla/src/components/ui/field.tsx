"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, use, useId, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type FieldContext = { id: string; describedBy: string | undefined; invalid: boolean };
const Context = createContext<FieldContext | null>(null);

function useField(): Partial<FieldContext> {
  return use(Context) ?? {};
}

/** Label, hint and error wired to whichever control sits inside. An error takes the hint's place, so the two never repeat each other. */
export function Field({
  label, hint, error, optional, aside, className, children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const t = useTranslations("common");
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  return (
    <Context value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={cn("grid gap-1.5", className)}>
        <div className="flex items-baseline justify-between gap-4">
          <label htmlFor={id} className="type-small font-medium text-ink">
            {label}
            {optional ? <span className="ms-2 font-normal text-muted">{t("optional")}</span> : null}
          </label>
          {aside}
        </div>
        {children}
        {error ? (
          <p id={errorId} role="alert" className="type-caption text-danger">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="type-caption text-muted">
            {hint}
          </p>
        ) : null}
      </div>
    </Context>
  );
}

const control = [
  "w-full border-0 border-b border-line-strong bg-transparent px-0 text-ink outline-none",
  "transition-[border-color,box-shadow] duration-200 placeholder:text-muted/80",
  "focus:border-ink focus:shadow-[0_1px_0_0_var(--ink)]",
  "aria-invalid:border-danger aria-invalid:shadow-[0_1px_0_0_var(--danger)]",
];

export function Input({ className, ...props }: ComponentProps<"input">) {
  const field = useField();
  return (
    <input
      id={field.id}
      aria-describedby={field.describedBy}
      aria-invalid={field.invalid || undefined}
      className={cn(control, "h-12", className)}
      {...props}
    />
  );
}

export function PasswordInput(props: ComponentProps<"input">) {
  const t = useTranslations("common.actions");
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className="pe-12" />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        className="absolute end-0 top-0 grid size-12 place-items-center text-muted hover:text-ink"
        aria-label={visible ? t("hide") : t("show")}
      >
        {visible ? <EyeOff className="size-5" strokeWidth={1.5} /> : <Eye className="size-5" strokeWidth={1.5} />}
      </button>
    </div>
  );
}

export function Textarea({
  className, limit, defaultValue, value, onChange, ...props
}: ComponentProps<"textarea"> & { limit?: number }) {
  const field = useField();
  const t = useTranslations("common");
  const [length, setLength] = useState(String(value ?? defaultValue ?? "").length);
  const used = value !== undefined ? String(value).length : length;
  return (
    <div>
      <textarea
        id={field.id}
        aria-describedby={field.describedBy}
        aria-invalid={field.invalid || undefined}
        maxLength={limit}
        defaultValue={defaultValue}
        value={value}
        onChange={(event) => {
          setLength(event.target.value.length);
          onChange?.(event);
        }}
        className={cn(control, "field-sizing-content min-h-24 resize-none py-3 leading-relaxed", className)}
        {...props}
      />
      {limit ? (
        <p className={cn("type-caption figures-tabular mt-1.5 text-end", used > limit * 0.9 ? "text-ink" : "text-muted")}>
          <span aria-hidden>
            {used} / {limit}
          </span>
          <span className="sr-only">{t("characters", { count: used, limit })}</span>
        </p>
      ) : null}
    </div>
  );
}

/** The platform's own select: it is the best one on every phone. */
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  const field = useField();
  return (
    <div className="relative">
      <select
        id={field.id}
        aria-describedby={field.describedBy}
        aria-invalid={field.invalid || undefined}
        className={cn(control, "h-12 cursor-pointer appearance-none pe-8 [&_option]:bg-raised [&_option]:text-ink", className)}
        {...props}
      >
        {children}
      </select>
      <svg aria-hidden viewBox="0 0 12 8" className="pointer-events-none absolute end-1 top-1/2 h-2 w-3 -translate-y-1/2 fill-none stroke-current text-muted">
        <path d="M1 1.5 6 6.5 11 1.5" strokeWidth="1.25" />
      </svg>
    </div>
  );
}
