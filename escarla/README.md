# Escarla

A private, identity-checked dating platform for adults, built for phones first. It has a public site, a members' app and an administration area, in English and Spanish. The United Kingdom is the first market.

Escarla is a dating service. It isn't a marketplace: there are no rates, offers, gifts or payments between members anywhere in it, and the message checks look for people who try to bring them in.

**It isn't open to the public yet.** Identity checks and payments are simulated until approved companies are connected, and the legal texts are drafts a solicitor has to review. [docs/REPORT.md](docs/REPORT.md) lists what works, what is demonstration only and what is still needed.

## Try it

You need [Node.js](https://nodejs.org) 22 or newer. Nothing else: no accounts, keys or database.

```sh
cd escarla
npm install
npm run dev
```

Open <http://localhost:3000>. The first page takes a few seconds, while the demonstration database is built.

Follow **Demonstration tools** at the top of the page to look around as one of three members or six members of staff, without a password. Or choose **Join** and register as somebody new: any address will do, because emails appear on the page instead of being sent.

- Everyone in the demonstration is fictional. Their photographs were generated and show nobody real, and each profile says so.
- Any of them can also sign in with a password, for example `clara@demo.escarla.example` and `demonstration`.
- Everything you do is kept in `escarla/.data`. Delete that folder to start again.

`npm run build` followed by `npm start` runs the same thing at full speed.

**On your phone**, connect it to the same Wi-Fi as the computer and open the address the terminal shows after **Network**, such as `http://192.168.1.20:3000`. If nothing appears, let Node.js through the computer's firewall. Installing Escarla like an app needs https, so that works only once it's online.

## Two ways to run

| | Demonstration | Live |
| --- | --- | --- |
| Starts when | nothing is configured | a Supabase project is configured |
| Members | fictional, labelled | real |
| Database | built in, or an ordinary PostgreSQL | Supabase PostgreSQL |
| Sign-in | our own | Supabase Auth |
| Photographs | a folder on the server | a private Supabase bucket |
| Email | shown on the page and at `/demo/mailbox` | sent through Resend |
| Identity checks and payments | simulated, and says so | off until a provider is connected |

The two can't be mixed. A half-configured live service refuses to start, live mode refuses a database that has held demonstration data, and the demonstration refuses one with real accounts.

## Guides

| | |
| --- | --- |
| [docs/REPORT.md](docs/REPORT.md) | What is finished, what is simulated, what is missing before launch, and how it was tested |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Putting a demonstration or the real service online, connecting providers, looking after it |
| [docs/SECURITY.md](docs/SECURITY.md) | How members and their data are protected, and the limits of that |
| [docs/SAFEGUARDING.md](docs/SAFEGUARDING.md) | What staff do when something is reported, including emergencies |
| [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md) | Product decisions made where the brief left room |
| [docs/INTERNATIONALISATION.md](docs/INTERNATIONALISATION.md) | Adding a language, a currency or a country |

## Finding your way around

```
content/        legal documents and help articles, as text files, per language
messages/       every word of the interface, per language
demo/           photographs of the fictional members
public/         icons, the site's own photography, the offline page
supabase/       database migrations and project settings
scripts/        migrations, demonstration data, database types, images
src/app/        pages and API routes
src/features/   what members and staff can do, one folder per subject
src/components/ building blocks and the design system
src/server/     sign-in, database, messages, billing, safety, email, scheduled jobs
src/i18n/       languages, currencies and regions
tests/          unit, database, browser and live tests
```

Colours, type and spacing are defined once, in `src/styles/globals.css`.

Rules about who may see or do what live in the database (`supabase/migrations`), so a mistake in a page can't get round them. The server checks them again before it asks.

## Commands

| | |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build, and running it |
| `npm run typecheck`, `npm run lint` | Types and code rules |
| `npm test` | Unit and database tests, about 15 seconds. No setup needed |
| `npm run test:e2e` | Browser tests of the demonstration on a phone and a desktop, about 4 minutes |
| `npm run test:live` | Browser tests of live mode against a Supabase on your machine. Needs Docker: see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#trying-live-mode-on-your-own-machine) |
| `npm run db:migrate` | Applies database changes to `DATABASE_URL`. Add `-- --plan` to see them first |
| `npm run db:types` | Rewrites the database types after a migration changes |

The browser tests need a browser once: `npx playwright install chromium`.

The database tests use a database of their own. To run them on another kind of server, start one on your machine and give its address: `TEST_DATABASE_URL=postgresql://… npm run test:db`. They empty it first, and refuse any address that isn't on your own machine. Do this whenever you've changed a database function: the built-in database does one thing at a time, so only a server shows what happens when two people act at the same moment.
