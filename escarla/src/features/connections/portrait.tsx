import type { ReactNode } from "react";
import { DemoTag, VerifiedMark } from "@/components/ui/marks";
import { MemberPhoto, type PhotoView } from "@/components/ui/member-photo";
import { Link } from "@/i18n/navigation";

/** Somebody already known: a portrait, a name, and what happens next. */
export function Portrait({ person, line, menu, children }: {
  person: { id: string; name: string; age: number; photo: PhotoView | null; place?: string; verified?: boolean; isDemo?: boolean };
  line?: ReactNode;
  menu?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="group relative flex h-full flex-col">
      <div className="@container relative">
        <MemberPhoto
          photo={person.photo}
          sizes="(min-width: 64rem) 21vw, (min-width: 40rem) 30vw, 45vw"
          className="aspect-[4/5]"
          imageClassName="transition-transform duration-700 ease-settle group-hover:scale-[1.015]"
        />
        {person.isDemo ? <DemoTag className="absolute start-2.5 bottom-2.5 bg-obsidian/55 text-ivory" /> : null}
      </div>
      <div className="mt-3 flex items-start gap-2">
        <div className="min-w-0 grow">
          <h2 className="font-display text-[1.25rem] leading-tight sm:text-[1.5rem]">
            <Link href={`/members/${person.id}`} className="outline-offset-4 after:absolute after:inset-0">
              {person.name}, <span className="figures-tabular">{person.age}</span>
            </Link>
            {person.verified ? <VerifiedMark compact className="ms-1.5 align-[-0.06em] text-[0.8em]" /> : null}
          </h2>
          {person.place ? <p className="type-small mt-0.5 text-muted">{person.place}</p> : null}
          {line ? <div className="type-small mt-1 text-muted">{line}</div> : null}
        </div>
        {menu}
      </div>
      {children ? <div className="relative z-10 mt-3 w-full sm:w-fit">{children}</div> : null}
    </article>
  );
}
