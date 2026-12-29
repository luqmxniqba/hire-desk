"use client";

import { setNonce } from "get-nonce";
import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { ToastProvider } from "./ui/toast";

const loadFeatures = () => import("./motion-features").then((module) => module.default);

/** Client-side plumbing shared by every interactive area. */
export function Providers({ nonce, children }: { nonce: string | undefined; children: ReactNode }) {
  // Dialogs lock scrolling with a style tag of their own, which the Content-Security-Policy
  // allows only when it carries this request's nonce.
  if (nonce) setNonce(nonce);
  return (
    <MotionConfig reducedMotion="user" nonce={nonce}>
      <LazyMotion strict features={loadFeatures}>
        <ToastProvider>{children}</ToastProvider>
      </LazyMotion>
    </MotionConfig>
  );
}
