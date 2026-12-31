import { notFound } from "next/navigation";
import { LeaveDemonstration, OpenAs } from "@/features/demo/demo-button";
import { personas, simulated, team } from "@/features/demo/personas";
import { Link } from "@/i18n/navigation";
import { isDemo } from "@/server/env";
import { getViewer } from "@/server/viewer";

export default async function DemoPage() {
  if (!isDemo()) notFound();
  const viewer = await getViewer();
  const name = viewer?.staff?.name ?? viewer?.displayName;
  return (
    <div className="page-width page-gutter py-14 lg:py-20">
      <div className="max-w-2xl">
        <h1 className="type-display">Look around as somebody</h1>
        <p className="type-lead mt-5 text-ink-soft">
          Choose a member to see Escarla from the inside, or a member of staff to see how it’s run. No password, and nothing
          here is real.
        </p>
        {viewer ? (
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
            <p>You’re signed in{name ? ` as ${name}` : ""}.</p>
            <LeaveDemonstration />
          </div>
        ) : null}
      </div>

      <section aria-labelledby="members" className="mt-16">
        <h2 id="members" className="type-heading">
          Members
        </h2>
        <ul className="mt-8 grid gap-x-8 gap-y-12 sm:grid-cols-3">
          {personas.map((person) => (
            <li key={person.key}>
              <OpenAs who={person.key}>
                {/* Served by a route that exists only in demonstrations. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/demo/portrait/${person.key}`}
                  alt=""
                  width={960}
                  height={1200}
                  className="aspect-4/5 w-full bg-sunk object-cover transition-opacity duration-300 group-hover:opacity-90"
                />
                <span className="mt-5 flex items-baseline justify-between gap-4 border-b border-line pb-3">
                  <span className="type-title underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-ornament">
                    {person.name}
                  </span>
                  <span className="type-small text-muted">{person.plan}</span>
                </span>
                <span className="mt-3 block text-ink-soft">{person.about}</span>
              </OpenAs>
            </li>
          ))}
        </ul>
        <p className="mt-10 max-w-2xl">
          Or{" "}
          <Link href="/join" className="underline decoration-ornament underline-offset-4">
            register as somebody new
          </Link>{" "}
          to see the introduction from the beginning. Any address will do: the confirmation code appears on the page.
        </p>
      </section>

      <section aria-labelledby="team" className="mt-20">
        <h2 id="team" className="type-heading">
          Staff
        </h2>
        <p className="mt-4 max-w-2xl text-ink-soft">
          Each role sees only what the work needs. In live use everyone here would also need two-step sign-in.
        </p>
        <ul className="mt-6 grid gap-x-12 border-t border-line md:grid-cols-2">
          {team.map((person) => (
            <li key={person.key} className="border-b border-line">
              <OpenAs who={person.key} className="py-5">
                <span className="flex items-baseline justify-between gap-6">
                  <span className="font-medium underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-ornament">
                    {person.role}
                  </span>
                  <span className="type-small text-muted">{person.name}</span>
                </span>
                <span className="type-small mt-1 block text-muted">{person.about}</span>
              </OpenAs>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="simulated" className="mt-20">
        <h2 id="simulated" className="type-heading">
          What is simulated
        </h2>
        <dl className="mt-6 border-t border-line">
          {simulated.map(([title, body]) => (
            <div key={title} className="grid gap-1 border-b border-line py-4 sm:grid-cols-[14rem_1fr]">
              <dt className="font-medium">{title}</dt>
              <dd className="text-ink-soft">{body}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/demo/mailbox" className="underline decoration-ornament underline-offset-4">
            Open the mailbox
          </a>
        </p>
      </section>
    </div>
  );
}
