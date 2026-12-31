"use client";

import { m } from "motion/react";
import { useTranslations } from "next-intl";
import { Dialog as Primitive } from "radix-ui";
import { Moving } from "@/components/moving";
import { Button, ButtonLink } from "@/components/ui/button";
import { MemberPhoto, type PhotoView } from "@/components/ui/member-photo";
import type { Somebody } from "./person";

const settle = [0.2, 0.7, 0.1, 1] as const;

/** Two people who chose each other: two portraits that move until they touch, and nothing louder. */
export function MatchMoment({ me, person, conversation, onClose }: {
  me: { name: string; photo: PhotoView | null };
  person: Somebody;
  conversation: string;
  onClose: () => void;
}) {
  const t = useTranslations("profile.like");
  const portrait = "aspect-[4/5] w-[min(38vw,14rem)] sm:w-60";
  return (
    <Primitive.Root open onOpenChange={(open) => !open && onClose()}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-fade-in" />
        <Primitive.Content
          data-tone="wine"
          className="fixed inset-0 z-50 grid content-center justify-items-center overflow-y-auto bg-canvas px-6 py-12 text-center outline-none data-[state=open]:animate-fade-in"
        >
          <Moving>
            <div aria-hidden className="flex">
              <m.div initial={{ x: "-34%", opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.9, ease: settle }}>
                <MemberPhoto photo={me.photo} sizes="240px" quiet priority className={portrait} />
              </m.div>
              <m.div
                initial={{ x: "34%", opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ duration: 0.9, ease: settle }}
                className="mt-10"
              >
                <MemberPhoto photo={person.photo} sizes="240px" quiet priority className={portrait} />
              </m.div>
            </div>
            <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55, duration: 0.5, ease: settle }}>
              <Primitive.Title className="type-display mt-10">{t("matchTitle", { name: person.name })}</Primitive.Title>
              <Primitive.Description className="type-lead mx-auto mt-3 max-w-md text-ink-soft">{t("matchBody")}</Primitive.Description>
              <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-5">
                <ButtonLink href={`/messages/${conversation}`} size="lg" className="min-w-52" onClick={onClose}>
                  {t("matchWrite")}
                </ButtonLink>
                <Button variant="quiet" size="lg" onClick={onClose}>
                  {t("matchLater")}
                </Button>
              </div>
            </m.div>
          </Moving>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
