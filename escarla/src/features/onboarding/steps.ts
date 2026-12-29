export const steps = [
  "about", "identity", "intentions", "place", "interests", "words", "photographs", "privacy", "standards",
] as const;
export type Step = (typeof steps)[number];

export const isStep = (value: unknown): value is Step => (steps as readonly unknown[]).includes(value);
export const stepIndex = (value: string): number => Math.max(0, (steps as readonly string[]).indexOf(value));
export const followingStep = (step: Step): Step | null => steps[steps.indexOf(step) + 1] ?? null;
export const earlierStep = (step: Step): Step | null => steps[steps.indexOf(step) - 1] ?? null;
