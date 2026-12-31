# Putting Escarla online

- [Before anything else](#before-anything-else)
- [A demonstration for other people to see](#a-demonstration-for-other-people-to-see)
- [The real service](#the-real-service)
- [Identity checks](#identity-checks)
- [Payments](#payments)
- [Writing help and translation](#writing-help-and-translation)
- [Scheduled work](#scheduled-work)
- [Trying live mode on your own machine](#trying-live-mode-on-your-own-machine)
- [Looking after it](#looking-after-it)
- [When something is wrong](#when-something-is-wrong)

## Before anything else

**Give Escarla a private repository of its own.** It currently sits in a folder of another project, and that repository is public: anybody can read how the safety checks work. From the top of that repository:

```sh
git subtree split --prefix escarla --branch escarla-only
git push <address of the new, empty, private repository> escarla-only:main
```

The new repository holds only Escarla, with its history. Don't add settings or keys to either one.

**Don't open registration to the public until everything in [REPORT.md](REPORT.md#before-real-people-can-join) is done.** The software doesn't make the service lawful or safe by itself. It needs a registered company, legal review, an identity-check company, trained people who answer reports, and a payment provider that has approved the business.

## A demonstration for other people to see

A demonstration shows only fictional people, is labelled on every page, and asks search engines to stay away. Anyone with the address can open it and look around as any of its members or staff, so treat what visitors type there as public, and put it behind your host's password if it's meant for a few people.

### On one ordinary server

```sh
npm ci
npm run build
SITE_URL=https://your-address npm start
```

Nothing else is needed. The database and uploaded pictures are kept in `.data`. Put a web server in front that provides https and sets `X-Real-IP` or `X-Forwarded-For`, because the limits on repeated sign-in attempts use that address.

### On Vercel

Vercel runs many short-lived copies of the server, so the built-in database isn't enough: each copy would have its own. Use an ordinary PostgreSQL 17 database, the version this has been tested with. Don't use Supabase for this one, because its database doesn't let the demonstration keep its own sign-in accounts.

1. Prepare the database from your own machine. The fictional messages are encrypted with `APP_SECRET`, so use the same one here and in step 3:

   ```sh
   export ESCARLA_MODE=demo DATABASE_URL='postgresql://…' APP_SECRET="$(openssl rand -base64 48)"
   npm run db:migrate
   npm run db:seed-demo
   echo "$APP_SECRET"
   ```

2. Create a Vercel project from the repository. If Escarla is still inside the other project, set **Root Directory** to `escarla`.
3. Add these settings, then deploy:

   | Name | Value |
   | --- | --- |
   | `ESCARLA_MODE` | `demo` |
   | `DATABASE_URL` | the same address, or its pooled version |
   | `APP_SECRET` | the one from step 1 |
   | `SITE_URL` | `https://` and the address of the site |

Two things are weaker than on one server. New messages may appear only after the page is refreshed, and a photograph somebody uploads may not be found by another copy of the server.

## The real service

These steps assume [Supabase](https://supabase.com) for the database, sign-in, photographs and live updates, [Resend](https://resend.com) for email, and [Vercel](https://vercel.com) for hosting. Paid plans are needed: Supabase Pro for backups, and Vercel Pro because its free plan is for personal, non-commercial use.

Do all of it twice: once for a private staging site, and once for the real one, with separate projects and separate secrets.

### 1. Create the Supabase project

Choose the **London** region, so that members' data stays in the United Kingdom, and a long random database password. Then, in the `escarla` folder:

```sh
npx supabase@3 login
npx supabase@3 link --project-ref <reference of the project>
npx supabase@3 config push
```

The last command shows what will change and asks before it does anything. It applies [supabase/config.jsonc](../supabase/config.jsonc), which closes Supabase's own registration (only Escarla's server may open accounts), sets password and code rules, and turns on two-step sign-in.

### 2. Change four settings by hand

| Where | Setting | Why |
| --- | --- | --- |
| Authentication, Rate Limits | **Enable IP address forwarding**: on | All sign-ins reach Supabase from Escarla's server. Without this it counts everybody as one visitor, and a busy evening would lock people out |
| Realtime, Settings | **Allow public access to channels**: off | Only private channels are used, and each checks who is listening |
| Integrations, Data API | **Enable Data API**: off | Escarla never uses it. A door nobody needs should be shut |
| Database, Settings, SSL Configuration | **Enforce SSL on incoming connections**: on | Refuses connections that aren't encrypted. Download the certificate on the same page: you'll need it in step 4 |

Also look at Project Settings, JWT Keys. New projects sign with an asymmetric key (ES256 or RS256) and need nothing. If yours still uses the older shared secret, migrate it there: sessions can then be checked without asking Supabase every time.

Leave Supabase's email settings and templates alone. Supabase never writes to members: Escarla sends every code itself, in the member's language.

### 3. Create the tables

In Supabase, choose **Connect** and copy the **Session pooler** address (port 5432).

```sh
export DATABASE_CA_CERT="$(cat path/to/certificate.crt)"   # from step 2
DATABASE_URL='postgresql://…:5432/postgres' npm run db:migrate -- --plan
DATABASE_URL='postgresql://…:5432/postgres' npm run db:migrate
```

`npx supabase@3 db push --remote` does the same job, and the two can be used in turn.

### 4. Collect the settings

[.env.example](../.env.example) lists every setting with a note on each. For the live service:

| Name | Where it comes from |
| --- | --- |
| `SITE_URL` | The public address, starting with `https://` |
| `DATABASE_URL` | Supabase, Connect, **Transaction pooler** (port 6543) |
| `DATABASE_CA_CERT` | The whole text of the certificate from step 2 |
| `SUPABASE_URL` | Supabase, Project Settings, API |
| `SUPABASE_PUBLISHABLE_KEY` | API Keys, begins `sb_publishable_` |
| `SUPABASE_SECRET_KEY` | API Keys, begins `sb_secret_`. The older `anon` and `service_role` keys aren't accepted |
| `APP_SECRET` | `openssl rand -base64 48` |
| `APP_ENCRYPTION_KEYS` | `node -e "console.log('v1:' + require('crypto').randomBytes(32).toString('base64'))"` |
| `CRON_SECRET` | `openssl rand -hex 32` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Step 5 |
| `SAFETY_ALERT_EMAIL` | The address your on-call service gives you. See [SAFEGUARDING.md](SAFEGUARDING.md#somebody-has-to-be-reachable) |

**Keep a copy of `APP_ENCRYPTION_KEYS` in a password manager or vault.** Messages, private notes and evidence can't be read without it, not by you and not from a backup.

### 5. Set up email

In Resend, add your domain and the DNS records it asks for, then create a key that may only send. Set `EMAIL_FROM` to something like `Escarla <hello@your-domain>`, with an address where replies are read.

Nobody can register without email: the first thing a new member needs is the code we send.

### 6. Deploy

Create a Vercel project from the private repository, enter the settings for the Production environment only, and deploy. [vercel.json](../vercel.json) already chooses London and one scheduled run a day.

Don't give preview deployments the live settings. Without any, a preview runs as a demonstration with a database of its own, which is enough to look at pages.

### 7. Check it

- The site opens, and there is no demonstration banner.
- Register with your own address. The code arrives, and it works.
- Fill in the company's details in `src/lib/company.ts`. Until then, every gap is highlighted on the legal pages.
- `curl -i https://your-address/api/cron/email` answers 404. With `-H "Authorization: Bearer $CRON_SECRET"` it answers 200 and says what it did.

### 8. Appoint the first owner

Register and confirm an account for that person in the ordinary way. They don't need to finish a profile. Then run this once in Supabase's SQL editor:

```sql
select app.make_first_owner('person@your-company.example', 'Full Name');
```

It works only while there is no owner. They sign in, open `/admin`, turn on two-step sign-in, and add everybody else under **Staff**. Give each person the narrowest role that lets them work: [SECURITY.md](SECURITY.md#staff) lists them.

**System** in the administration area shows whether each service is connected, and when each scheduled job last ran.

## Identity checks

A specialist looks at the document and the face. Escarla sends the member there and is told only the answer: over 18 or not, and whether the live photograph matched. No document, document number, address or face template should ever reach this application, so choose that option with the provider.

Until one is connected, nobody can like or write to anybody. Members can register and look around, and the site says that checks aren't open yet.

To connect one:

1. In `src/server/verification/`, write a class or object that implements `VerificationProvider`. `begin()` starts a check and returns the address to send the member to. Pass on `verificationId` or `reference`, so you can recognise the answer.
2. Add it to `providers` in `src/server/verification/index.ts`, and its name to `VERIFICATION_PROVIDER` in `src/server/env.ts`.
3. Add a route for the provider's webhook, for example `src/app/api/webhooks/identity/route.ts`. **Check the signature first**, against the raw body. Then call `recordOutcome(verificationId, { over18, photoMatched, failureCode })`. Repeated messages do no harm.
4. Set `VERIFICATION_PROVIDER` to the new name, and fill in `verification_provider` in `src/lib/company.ts`.

What happens next is already built:

| Answer | Result |
| --- | --- |
| Over 18, face matches | Verified for two years, then asked again |
| Over 18, face unclear or different | A person decides, under **Identity checks** |
| Under 18 | The account is out of reach at once, and an emergency case opens |

Questions for the provider: does the method meet Ofcom's criteria for highly effective age assurance, where are images processed, how soon are they deleted, and what happens to people without a passport or driving licence?

## Payments

Nobody can pay until this is done, and the pages say that paid memberships aren't on sale.

**Get written approval first.** Payment companies treat dating as a restricted business, and describing this one as "sugar dating" may lead to a refusal, or to an account closed later with money held back. Describe it as it is: a subscription for adults, with verified identities, moderation, and no payments between members.

To connect one:

1. Implement `PaymentProvider` in `src/server/billing/`. `charge()` takes a payment from the method a member has saved, and must never charge twice for the same `key`. `refund()` returns money to the way it was paid.
2. Add it to `providers` in `src/server/billing/provider.ts`, and its name to `BILLING_PROVIDER` in `src/server/env.ts`.
3. Collect the card on the provider's own page or form, before `subscribe()` is called, so that card numbers never touch this application. If the form is embedded in the page, add the provider's address to the security policy in `src/proxy.ts`.
4. Handle its webhooks for payments that settle later, disputes and expired cards, checking each signature.
5. Set `BILLING_PROVIDER`, and fill in `payment_provider` in `src/lib/company.ts`.

Escarla itself decides when to charge, how much, and what is refunded. It doesn't use the provider's subscriptions, because UK rules on reminders, cooling-off and cancellation have to match what members were told. Prices and offers are changed in the administration area, and a new price never reaches an existing member without notice.

## Writing help and translation

Optional. Without it, suggestions come from simple rules and translation is switched off.

Set `ANTHROPIC_API_KEY` and `ASSIST_MODEL`. Before you do, sign the provider's data processing terms, check where the text is processed and for how long it is kept, and name the provider in the privacy policy. The model sees only what somebody asks for help with: a member's own draft, a message they want translated, what two connected people have in common and show each other, a question to Support, or, when a reviewer wants a summary, what the reports in a case say. Escarla adds no names, but people may write them. The model never sends anything. Members can switch the help off, and then their words aren't used when another member asks either.

## Scheduled work

Each job can be run at any time, and running one twice does no harm.

| Job | What it does | Best |
| --- | --- | --- |
| `emergencies` | Tells the safety team again about an emergency nobody has taken, or an intimate picture that has to come down within a day | every 10 minutes |
| `email` | Sends anything that couldn't be sent straight away | every 10 minutes |
| `memberships` | Renews, retries failed payments, starts and ends memberships | every hour |
| `suspensions` | Lifts suspensions that have ended | every hour |
| `reminders` | Renewal reminders the law asks for | once a day |
| `retention` | Deletes what has been kept long enough, including closed accounts | once a day |
| `figures` | Counts the day for the administration charts | once a day |

`vercel.json` runs all of them once a day, which every plan allows and which isn't enough for the real service. On Vercel Pro, replace `crons` with:

```json
"crons": [
  { "path": "/api/cron/emergencies", "schedule": "*/10 * * * *" },
  { "path": "/api/cron/email", "schedule": "*/10 * * * *" },
  { "path": "/api/cron/memberships", "schedule": "7 * * * *" },
  { "path": "/api/cron/suspensions", "schedule": "22 * * * *" },
  { "path": "/api/cron/reminders", "schedule": "40 8 * * *" },
  { "path": "/api/cron/retention", "schedule": "17 3 * * *" },
  { "path": "/api/cron/figures", "schedule": "5 2 * * *" }
]
```

Vercel sends `CRON_SECRET` by itself. Another scheduler has to send the header `Authorization: Bearer <CRON_SECRET>`. Have it, or your monitoring, tell you when an answer isn't 200: a stopped `memberships` or `reminders` job is a legal problem as well as a technical one.

## Trying live mode on your own machine

You need [Docker](https://www.docker.com). In the `escarla` folder:

```sh
npx supabase@3 start
npm run test:live
```

The tests build the site, empty the local Supabase database, register people through the browser with a stand-in for the email service, and check sign-in, two-step sign-in, live messages, photographs and staff access. They refuse to touch a Supabase that isn't on your machine, or one with accounts they didn't make.

To use it yourself instead, run `npx supabase@3 status`, put its values into `.env.local` with `SITE_URL=http://localhost:3000`, run `npm run db:migrate` with the same `DATABASE_URL`, and start `npm run dev`. Without `RESEND_API_KEY` nothing is sent, and the server log shows the subject of each email instead, codes included.

## Looking after it

**New versions.** Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run test:e2e`, and the database tests [on a server](../README.md#commands) if a database function has changed. Apply new migrations, then deploy. Never edit a migration that has been applied: add another file. Write each one so that the version still running keeps working while the new one goes out.

**Backups.** Supabase Pro keeps daily backups of the database for seven days, and point-in-time recovery costs extra. **Photographs aren't in those backups.** Copy the `member-media` bucket somewhere else on a schedule, with the same care about who can open it. Practise a restore before launch. Then say in the privacy policy how long deleted data can survive in a backup: the draft doesn't mention it yet.

**Changing `APP_ENCRYPTION_KEYS`.** Put a new key in front and keep the old one: `v2:<new>,v1:<old>`. New text uses the first, and older text still opens with its own. Removing an old key makes everything it sealed unreadable.

**Changing `APP_SECRET`.** Everybody is signed out, recovery codes stop working, and the list of addresses that may not register again is forgotten. Do it if the secret may have leaked, and otherwise leave it.

**Changing `SUPABASE_SECRET_KEY`.** Create a second key in Supabase, deploy with it, then delete the first.

**Someone leaves the team.** Remove them under **Staff** the same day. They lose access at once.

## When something is wrong

Members see a short reference and never the cause. Search the server log for it, or for these beginnings:

| In the log | Means |
| --- | --- |
| `[action] fault`, `[api] fault` | Something a person asked for failed, with its reference |
| `[job] … failed` | A scheduled job. The same reference is on the **System** page |
| `[email]` | An email couldn't be sent. It's tried up to five times |
| `[auth]` | Supabase refused or couldn't be reached |
| `[crypto]` | Something couldn't be decrypted. A key is missing or has changed |
| `[assist]` | Writing help failed. Members were offered the simple version |
| `[safety]` | The team couldn't be told about an emergency. Look at the open cases now |
| `[i18n]` | A text is missing in one language |

| What you see | What to look at |
| --- | --- |
| The service doesn't start | The first error names the setting that is missing or wrong |
| "certificate" in a database error | `DATABASE_CA_CERT` is missing, or cut short when it was pasted |
| Many people can't sign in at a busy time | IP address forwarding in step 2 |
| Nobody receives codes | **System**, then the domain and key in Resend |
| Messages arrive only after a refresh | Realtime in Supabase, and whether something blocks web sockets |
