"use client";

import { LazyMotion } from "motion/react";
import type { ReactNode } from "react";

const features = () => import("./motion-features").then((module) => module.default);

/**
 * Goes around the few things that move, never around a page. The animation code arrives late, and
 * React then rebuilds whatever is inside that it has not finished with. Around a page, that would
 * throw away what the server had just sent.
 */
export function Moving({ children }: { children: ReactNode }) {
  return (
    <LazyMotion strict features={features}>
      {children}
    </LazyMotion>
  );
}
