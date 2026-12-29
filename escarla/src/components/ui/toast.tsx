"use client";

import { AnimatePresence, m } from "motion/react";
import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { Moving } from "@/components/moving";
import { cn } from "@/lib/cn";

type Toast = { id: number; text: ReactNode; tone: "neutral" | "danger"; action?: { label: string; run: () => void } };
type Show = (text: ReactNode, options?: { tone?: Toast["tone"]; action?: Toast["action"] }) => void;

const Context = createContext<Show>(() => undefined);
export const useToast = () => use(Context);

/** One short line at a time, announced politely, above the bottom navigation. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback<Show>((text, options) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), text, tone: options?.tone ?? "neutral", action: options?.action });
    timer.current = setTimeout(() => setToast(null), options?.action ? 7000 : 4500);
  }, []);
  const value = useMemo(() => show, [show]);
  return (
    <Context value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-60 flex justify-center"
      >
        <Moving>
          <AnimatePresence mode="wait">
            {toast ? (
              <m.div
                key={toast.id}
                data-tone="ink"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={{ duration: 0.28, ease: [0.2, 0.7, 0.1, 1] }}
                className={cn(
                  "pointer-events-auto flex max-w-lg items-center gap-5 rounded-sm bg-raised py-3.5 ps-5 pe-4 text-[0.9375rem] text-ink shadow-float",
                  toast.tone === "danger" && "border-s-2 border-danger",
                )}
              >
                <span>{toast.text}</span>
                {toast.action ? (
                  <button
                    type="button"
                    className="tap-target -my-2 px-2 font-medium text-ornament-text underline underline-offset-4"
                    onClick={() => {
                      toast.action?.run();
                      setToast(null);
                    }}
                  >
                    {toast.action.label}
                  </button>
                ) : null}
              </m.div>
            ) : null}
          </AnimatePresence>
        </Moving>
      </div>
    </Context>
  );
}
