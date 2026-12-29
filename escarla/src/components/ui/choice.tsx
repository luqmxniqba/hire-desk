import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type InputProps = Omit<ComponentProps<"input">, "type" | "children" | "title">;

/** A checkbox or radio that looks like a chip. The native input does the work. */
export function ChoiceChip({
  type = "checkbox",
  children,
  className,
  ...props
}: InputProps & { type?: "checkbox" | "radio"; children: ReactNode }) {
  return (
    <label
      className={cn(
        "inline-flex min-h-11 cursor-pointer items-center rounded-sm border border-line-strong/70 px-4 text-[0.9375rem] text-ink",
        "transition-colors duration-150 hover:border-ink",
        "has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent",
        "has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-(--focus)",
        "has-disabled:cursor-not-allowed has-disabled:opacity-45",
        className,
      )}
    >
      <input type={type} className="sr-only" {...props} />
      {children}
    </label>
  );
}

/** A fuller choice, with a line of explanation. Used where the difference matters. */
export function ChoiceCard({
  type = "radio",
  title,
  detail,
  error,
  className,
  ...props
}: InputProps & {
  type?: "checkbox" | "radio";
  title: ReactNode;
  detail?: ReactNode;
  error?: string;
}) {
  const errorId = `${useId()}-error`;
  const choice = (
    <label
      className={cn(
        "group flex cursor-pointer items-start gap-4 border-b border-line py-4 transition-colors",
        "has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-(--focus)",
        "has-disabled:cursor-not-allowed has-disabled:opacity-45",
        className,
      )}
    >
      <input
        type={type}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="peer sr-only"
        {...props}
      />
      <span
        aria-hidden
        className={cn(
          "mt-1 grid size-5 shrink-0 place-items-center border border-line-strong transition-colors group-hover:border-ink",
          "after:size-2.5 after:scale-0 after:bg-on-accent after:transition-transform after:duration-200",
          "peer-checked:border-accent peer-checked:bg-accent peer-checked:after:scale-100",
          type === "radio" ? "rounded-full after:rounded-full" : "rounded-xs after:rounded-xs",
          error && "border-danger",
        )}
      />
      <span className="grid gap-0.5">
        <span className="font-medium text-ink">{title}</span>
        {detail ? <span className="type-small text-muted">{detail}</span> : null}
      </span>
    </label>
  );
  if (!error) return choice;
  return (
    <div>
      {choice}
      <p id={errorId} role="alert" className="pt-2 type-caption text-danger">
        {error}
      </p>
    </div>
  );
}

/** On or off, taking effect at once. */
export function Switch({
  label,
  detail,
  className,
  ...props
}: InputProps & { label: ReactNode; detail?: ReactNode }) {
  return (
    <label
      className={cn(
        "flex min-h-14 cursor-pointer items-start justify-between gap-8 py-4 has-disabled:cursor-not-allowed has-disabled:opacity-50",
        className,
      )}
    >
      <span className="grid gap-0.5">
        <span className="font-medium text-ink">{label}</span>
        {detail ? <span className="max-w-prose type-small text-muted">{detail}</span> : null}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" {...props} />
      <span
        aria-hidden
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full border border-line-strong transition-colors duration-200",
          "after:absolute after:start-[3px] after:top-1/2 after:size-4 after:-translate-y-1/2 after:rounded-full after:bg-line-strong",
          "after:transition-[translate,background-color] after:duration-200",
          "peer-checked:border-accent peer-checked:bg-accent peer-checked:after:translate-x-5 peer-checked:after:bg-on-accent",
          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-(--focus)",
        )}
      />
    </label>
  );
}

export function Fieldset({
  legend,
  hint,
  error,
  className,
  children,
}: {
  legend: ReactNode;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") ||
    undefined;
  return (
    <fieldset aria-describedby={describedBy} className={cn("min-w-0", className)}>
      <legend className="type-small font-medium text-ink">{legend}</legend>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 type-caption text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1 type-caption text-danger">
          {error}
        </p>
      ) : null}
      <div className="mt-3">{children}</div>
    </fieldset>
  );
}
