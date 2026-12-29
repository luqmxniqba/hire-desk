"use client";

import { Slider } from "radix-ui";
import { useState } from "react";

/** Two ages on one line. Arrow keys move each end; the numbers are always visible as text. */
export function AgeRange({
  names, labels, defaultValue, minimum = 18, maximum = 99,
}: {
  names: [string, string];
  labels: [string, string];
  defaultValue: [number, number];
  minimum?: number;
  maximum?: number;
}) {
  const [ages, setAges] = useState(defaultValue);
  return (
    <div>
      <p className="figures-tabular flex items-baseline gap-3 font-display text-[1.75rem] leading-none" aria-hidden>
        <span>{ages[0]}</span>
        <span className="h-px w-6 self-center bg-line-strong" />
        <span>{ages[1]}</span>
      </p>
      <Slider.Root
        value={ages}
        onValueChange={(next) => setAges([next[0]!, next[1]!])}
        min={minimum}
        max={maximum}
        step={1}
        minStepsBetweenThumbs={1}
        className="relative mt-3 flex h-11 w-full touch-none items-center select-none"
      >
        <Slider.Track className="relative h-px grow bg-line-strong">
          <Slider.Range className="absolute inset-y-[-0.5px] bg-accent" />
        </Slider.Track>
        {labels.map((label) => (
          <Slider.Thumb
            key={label}
            aria-label={label}
            className="block size-6 cursor-grab rounded-full border border-accent bg-raised shadow-lift transition-shadow active:cursor-grabbing"
          />
        ))}
      </Slider.Root>
      <input type="hidden" name={names[0]} value={ages[0]} />
      <input type="hidden" name={names[1]} value={ages[1]} />
    </div>
  );
}
