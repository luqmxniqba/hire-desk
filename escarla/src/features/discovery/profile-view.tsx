import { useTranslations } from "next-intl";
import { Fragment, type ReactNode } from "react";
import { BackButton } from "@/components/app/back-button";
import { DemoTag, VerifiedMark } from "@/components/ui/marks";
import { Avatar } from "@/components/ui/member-photo";
import { useFormat } from "@/i18n/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { useLanguageName } from "@/lib/language-name";
import { typeset } from "@/lib/typography";
import { lifestyleKeys, toneSurface } from "@/lib/vocabulary";
import { PhotoGallery, ProfilePhoto } from "./photo-gallery";
import { PrivateNote } from "./private-note";
import { ProfileActions, ProfileSafety, type Standing } from "./profile-actions";
import type { Profile } from "./profile-data";
import { useReason } from "./reason";

/**
 * A profile laid out as a magazine would introduce someone: an opening portrait, their own line
 * about themselves, then photographs and answers taking turns down the page. The member chooses
 * the colour it is printed on.
 */
export function ProfileView({ profile, report }: { profile: Profile; report: boolean }) {
  const t = useTranslations("profile.view");
  const v = useTranslations("vocabulary");
  const format = useFormat();
  const language = useLanguageName();
  const say = useReason();
  const { name } = profile;
  const person = { id: profile.id, name, photo: profile.photo };
  const standing: Standing = {
    isSelf: profile.isSelf,
    connected: profile.connected,
    likedByMe: profile.likedByMe,
    likesMe: profile.likesMe,
    saved: profile.saved,
    conversation: profile.conversation,
  };
  const [first, ...rest] = profile.photos;
  const spreads = Array.from({ length: Math.max(rest.length, profile.prompts.length) }, (_, index) => ({
    photo: rest[index],
    prompt: profile.prompts[index],
  }));
  const surface = toneSurface[profile.tone];
  const about = [profile.occupation && typeset(profile.occupation), profile.pronouns, profile.genderDetail && typeset(profile.genderDetail)];

  const facts: [string, ReactNode][] = [];
  if (profile.intentions.length) facts.push([t("lookingFor"), profile.intentions.map((value) => v(`intention.${value}`)).join(", ")]);
  if (profile.pace) facts.push([t("pace"), v(`pace.${profile.pace}`)]);
  if (profile.interests.length) facts.push([t("interests"), profile.interests.map((value) => v(`interest.${value}`)).join(", ")]);
  if (profile.languages.length) facts.push([t("languages"), profile.languages.map(language).join(", ")]);
  const habits = lifestyleKeys.filter((key) => profile.lifestyle[key]);
  if (habits.length) {
    facts.push([
      t("lifestyle"),
      habits.map((key) => v(`lifestyleOption.${key}.${profile.lifestyle[key]}` as "lifestyleOption.rhythm.early")).join(", "),
    ]);
  }

  return (
    <PhotoGallery person={person} photos={profile.photos} reportable={!profile.isSelf}>
      <article data-tone={surface} className="flex grow flex-col bg-canvas">
        {/* The opening spread */}
        <div className="relative lg:grid lg:min-h-[min(100svh-5.0625rem-var(--banner),58rem)] lg:grid-cols-12">
          <div className="absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex justify-between lg:hidden">
            <BackButton fallback="/discover" className="bg-obsidian/55 text-ivory" />
          </div>
          {/* On a short phone the photograph leaves room for the name beneath it. */}
          {first ? (
            <ProfilePhoto photo={first} number={1} priority sizes="(min-width: 64rem) 58vw, 100vw" className="aspect-[4/5] max-lg:max-h-[max(18rem,100svh-17rem)] max-md:[&_img]:object-[50%_30%] md:max-lg:aspect-[8/7] md:max-lg:[&_img]:object-[50%_18%] lg:col-span-7 lg:aspect-auto lg:h-full" />
          ) : null}
          <div className="page-gutter flex flex-col pt-7 pb-10 lg:col-span-5 lg:justify-end lg:px-14 lg:pt-20 lg:pb-16 xl:px-20">
            <p className="flex flex-wrap items-center gap-2.5 empty:hidden lg:mb-auto">
              {profile.isDemo ? <DemoTag className="py-1" /> : null}
              {profile.isSelf ? <span className="type-small text-muted">{t("selfBar")}</span> : null}
              {profile.likesMe && !profile.connected ? (
                <span className="type-small text-ornament-text">{t("likesYou", { name })}</span>
              ) : null}
            </p>
            <h1 className="type-hero mt-4 lg:mt-16">
              {name}, <span className="figures-tabular">{profile.age}</span>
            </h1>
            <p className="mt-3 text-ink-soft lg:mt-5">
              {[profile.place, profile.away, profile.active ? t("active") : null].filter(Boolean).join(" · ")}
            </p>
            {about.some(Boolean) ? <p className="mt-1 text-muted">{about.filter(Boolean).join(" · ")}</p> : null}
            {profile.headline ? (
              <p className="mt-7 max-w-lg font-display text-[1.5rem] leading-[1.3] font-light text-balance italic lg:mt-9 lg:text-[1.875rem]">
                {typeset(profile.headline)}
              </p>
            ) : null}
            {profile.verified ? <VerifiedMark className="type-small mt-6 text-ink-soft" /> : null}
            <div className="mt-9 hidden lg:block">
              <ProfileActions person={person} standing={standing} />
            </div>
          </div>
        </div>

        {/* On a desk the controls follow the reader down the page; on a phone they sit under the thumb. */}
        <div className="sticky top-20 z-20 hidden border-y border-line bg-canvas lg:block">
          <div className="page-width page-gutter flex h-18 items-center justify-between gap-8">
            <div className="flex items-center gap-4 font-display text-[1.375rem]">
              <Avatar photo={profile.photo} name={name} size="sm" />
              <span aria-hidden>{name}</span>
            </div>
            <div className="shrink-0">
              <ProfileActions person={person} standing={standing} compact />
            </div>
          </div>
        </div>

        <div className="page-width page-gutter w-full py-12 lg:py-24">
          {profile.introduction || profile.reasons.length > 0 || !profile.isSelf ? (
            <div className="grid gap-12 lg:grid-cols-12 lg:gap-14">
              {profile.introduction ? (
                <section aria-label={t("about", { name })} className="lg:col-span-7">
                  <p className="text-[1.125rem] leading-[1.7] whitespace-pre-line text-ink-soft lg:text-[1.25rem]">
                    {typeset(profile.introduction)}
                  </p>
                </section>
              ) : null}
              {profile.isSelf ? null : (
                <section className="border-t border-line pt-6 lg:col-span-4 lg:col-start-9 lg:self-start">
                  <h2 className="type-title">{t("common")}</h2>
                  {profile.reasons.length > 0 ? (
                    <ul className="mt-4 grid gap-3">
                      {profile.reasons.map((reason) => (
                        <li key={reason.kind} className="flex gap-3">
                          <span aria-hidden className="mt-[0.7em] h-px w-4 shrink-0 bg-ornament" />
                          <span>{say(reason, 5)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-muted">{t("commonNone")}</p>
                  )}
                </section>
              )}
            </div>
          ) : null}

          {/* Photographs and answers take turns, changing sides as they go. */}
          <div className="mt-14 grid gap-14 empty:hidden md:gap-20 lg:mt-28 lg:gap-28">
            {spreads.map(({ photo, prompt }, index) => {
              const flipped = index % 2 === 1;
              return (
                <Fragment key={photo?.id ?? prompt?.prompt}>
                  <div className={cn("grid items-center gap-9 md:grid-cols-12 lg:gap-14", !photo && "md:justify-items-start")}>
                    {photo ? (
                      <ProfilePhoto
                        photo={photo}
                        number={index + 2}
                        sizes="(min-width: 48rem) 46vw, 92vw"
                        className={cn("aspect-[4/5]", flipped ? "md:order-2 md:col-span-6 md:col-start-7 lg:col-span-5 lg:col-start-8" : "md:col-span-6")}
                      />
                    ) : null}
                    {prompt ? (
                      <figure className={cn(photo ? (flipped ? "md:col-span-6 md:col-start-1" : "md:col-span-6 lg:col-span-5 lg:col-start-8") : "md:col-span-9 lg:col-span-8")}>
                        <figcaption className="text-ornament-text">{v(`prompt.${prompt.prompt}`)}</figcaption>
                        <blockquote className="type-heading mt-3">{typeset(prompt.answer)}</blockquote>
                      </figure>
                    ) : null}
                  </div>
                </Fragment>
              );
            })}
          </div>

          <div className="mt-16 grid gap-12 border-t border-line pt-10 lg:mt-28 lg:grid-cols-12 lg:gap-14 lg:pt-14">
            <div className="lg:col-span-7">
              {facts.length > 0 ? (
                <dl>
                  {facts.map(([label, value]) => (
                    <div key={label} className="grid gap-x-8 gap-y-1 border-b border-line py-4 first:pt-0 sm:grid-cols-[10rem_minmax(0,1fr)]">
                      <dt className="text-muted">{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              <p className={cn("type-small text-muted", facts.length > 0 && "pt-4")}>{t("joined", { date: format.dateTime(profile.joinedAt, "month") })}</p>
            </div>
            <div className="grid content-start gap-10 lg:col-span-4 lg:col-start-9">
              {profile.verified ? (
                <section>
                  <h2 className="flex items-center gap-2.5 font-medium">
                    <VerifiedMark compact className="text-[1.15em]" />
                    {t("verifiedTitle")}
                  </h2>
                  <p className="type-small mt-2 text-muted">{t("verifiedBody", { name })}</p>
                  <Link href="/help/identity-check" className="type-small mt-1 inline-flex min-h-11 items-center underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
                    {t("verifiedMore")}
                  </Link>
                </section>
              ) : null}
              {profile.note !== null ? <PrivateNote person={profile.id} note={profile.note} /> : null}
              {report ? (
                <section>
                  <h2 className="font-medium">{t("safetyTitle")}</h2>
                  <p className="type-small mt-2 text-muted">{t("safetyBody")}</p>
                  <div className="mt-2"><ProfileSafety person={person} /></div>
                </section>
              ) : null}
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 z-20 mt-auto border-t border-line bg-canvas lg:hidden">
          <div className="page-gutter pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <ProfileActions person={person} standing={standing} compact />
          </div>
        </div>
      </article>
    </PhotoGallery>
  );
}
