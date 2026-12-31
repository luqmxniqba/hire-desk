import { cn } from "@/lib/cn";
import type { Person } from "./person";
import { PersonCard } from "./person-card";

/**
 * One person opens the page as a spread. The rest follow in three staggered columns on a desk, and
 * on a phone in a rhythm of two small portraits and one large, so it reads as pages and not a list.
 */
export function Gallery({ people }: { people: Person[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-8 sm:gap-y-14 lg:grid-cols-12 lg:gap-x-12 lg:gap-y-20">
      {people.map((person, index) => {
        const lead = index === 0;
        const alone = index === people.length - 1 && index % 3 === 1;
        const wide = !lead && (index % 3 === 0 || alone);
        return (
          <li
            key={person.id}
            className={cn(
              lead ? "col-span-2 lg:col-span-12" : "lg:col-span-4",
              wide && "col-span-2 sm:col-span-1",
              !lead && index % 3 === 2 && "lg:mt-20",
              // A card removes itself when someone is blocked; the space goes with it.
              "empty:hidden",
            )}
          >
            <PersonCard
              person={person}
              size={lead ? "lead" : wide ? "medium" : "small"}
              priority={index < 2}
              sizes={
                lead
                  ? "(min-width: 64rem) 46vw, (min-width: 40rem) 46vw, 92vw"
                  : `(min-width: 64rem) 28vw, (min-width: 40rem) 46vw, ${wide ? "92vw" : "45vw"}`
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
