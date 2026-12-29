"use client";

import { setNonce } from "get-nonce";
import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { ToastProvider } from "./ui/toast";

const loadFeatures = () => import("./motion-features").then((module) => module.default);

let first: string | undefined;

/**
 * Dialogs lock scrolling with a style tag of their own, which the Content-Security-Policy allows only
 * when it carries the right nonce. A page keeps the policy it was loaded with for as long as it is
 * open, so once somebody moves on without a full load the first nonce stays the right one.
 */
function pageNonce(nonce: string | undefined): string | undefined {
  if (typeof window === "undefined") return nonce;
  first ??= nonce;
  if (first) setNonce(first);
  return first;
}

/** Client-side plumbing shared by every interactive area. */
export function Providers({ nonce, children }: { nonce: string | undefined; children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" nonce={pageNonce(nonce)}>
      <LazyMotion strict features={loadFeatures}>
        <ToastProvider>{children}</ToastProvider>
      </LazyMotion>
    </MotionConfig>
  );
}
