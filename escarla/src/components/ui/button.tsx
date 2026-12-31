import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { Coming } from "./coming";

export const buttonStyles = cva(
  [
    "relative inline-flex select-none items-center justify-center gap-2.5 whitespace-nowrap rounded-sm text-center",
    "font-medium leading-none transition-[background-color,color,border-color,opacity] duration-200",
    "disabled:opacity-45 aria-busy:cursor-progress aria-busy:opacity-70 has-data-coming:cursor-progress has-data-coming:opacity-70",
    "[&_svg]:size-[1.15em] [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary: "bg-accent text-on-accent hover:bg-accent-hover",
        outline: "border border-line-strong text-ink hover:border-ink hover:bg-ink/[0.04]",
        quiet:
          "text-ink underline decoration-ink/30 decoration-1 underline-offset-[0.35em] hover:decoration-ink",
        plain: "text-ink hover:bg-ink/[0.06]",
        danger: "border border-danger/60 text-danger hover:border-danger hover:bg-danger-soft",
      },
      size: {
        sm: "h-10 px-4 text-[0.875rem]",
        md: "h-12 px-6 text-[0.9375rem]",
        lg: "h-14 px-8 text-base",
        icon: "size-11 rounded-full p-0 text-[1.125rem]",
      },
      width: { auto: "", full: "w-full" },
    },
    compoundVariants: [{ variant: "quiet", size: ["sm", "md", "lg"], className: "px-0" }],
    defaultVariants: { variant: "primary", size: "md", width: "auto" },
  },
);

type Style = VariantProps<typeof buttonStyles>;

export function Button({
  className, variant, size, width, pending = false, type = "button", disabled, children, ...props
}: ComponentProps<"button"> & Style & { pending?: boolean }) {
  return (
    <button
      type={type}
      className={cn(buttonStyles({ variant, size, width }), className)}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {children}
    </button>
  );
}

export function ButtonLink({
  className, variant, size, width, children, ...props
}: ComponentProps<typeof Link> & Style & { children: ReactNode }) {
  return (
    <Link className={cn(buttonStyles({ variant, size, width }), className)} {...props}>
      {children}
      <Coming className="hidden" />
    </Link>
  );
}
