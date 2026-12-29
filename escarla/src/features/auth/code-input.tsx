"use client";

import { useRef, type ComponentProps } from "react";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";

/** One field, not six: it pastes, autofills from messages and reads properly aloud. */
export function CodeInput({ className, onComplete, ...props }: ComponentProps<"input"> & { onComplete?: () => void }) {
  const submitted = useRef("");
  return (
    <Input
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9 ]*"
      maxLength={7}
      required
      onInput={(event) => {
        const digits = event.currentTarget.value.replace(/\D/g, "");
        if (digits.length === 6 && digits !== submitted.current) {
          submitted.current = digits;
          onComplete?.();
        }
      }}
      className={cn("figures-tabular h-16 font-display text-[2.25rem] tracking-[0.28em]", className)}
      {...props}
    />
  );
}
