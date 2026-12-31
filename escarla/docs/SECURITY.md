# How members and their data are protected

What the software does, what it can't do, and what is left to you. For a founder to read once, and for developers and testers to check against the code.

- [In short](#in-short)
- [Signing in](#signing-in)
- [Staff](#staff)
- [Who can see what](#who-can-see-what)
- [Messages and other private words](#messages-and-other-private-words)
- [Photographs](#photographs)
- [What a page may do](#what-a-page-may-do)
- [Repeated attempts](#repeated-attempts)
- [Secrets](#secrets)
- [What is written down](#what-is-written-down)
- [What a thief could do](#what-a-thief-could-do)
- [Known limits](#known-limits)
- [Before launch](#before-launch)
- [If something leaks](#if-something-leaks)

## In short

- Every request is checked three times: by the page or action, by the function it calls, and by the database itself.
- Messages, private notes and evidence are encrypted before they're stored. This isn't end-to-end encryption: the server can read them, which is how scams are caught and reports are looked into.
- We never receive an identity document or a card number.
- We don't store IP addresses or anybody's exact location.
- Nobody outside has tested this yet. [That has to happen](#before-launch) before real people join.

## Signing in

| | |
| --- | --- |
| Password | At least 12 characters, and none of the ones everybody tries first. In live use Supabase stores it, as a one-way hash |
| Two steps | Any member can add an authenticator app, with recovery codes for when it's lost |
| Emailed codes | Six digits that work once, for 15 minutes |
| How long it lasts | 30 days. Members can see every device under Settings, Security, and end any of them |
| Changing a password | Signs out every other device, and an email tells the owner |
| Sensitive steps | A new address, a new password, switching two steps off and deleting the account all ask for the password again |

**Nobody can find out who is a member.** Registering, signing in and resetting a password look the same, and take as long, whether or not an address has an account.

**A session works only in the browser that opened it.** A live page holds a token from Supabase, for live updates. Copied elsewhere, it opens nothing here.

**Supabase's own doors are closed.** Its registration is switched off, its data interface is switched off, and even with its public key nobody can read a table. The live tests try.

## Staff

Staff sign in like anybody else, and then need more:

- **Two-step sign-in**, always. Without it no page of the administration opens.
- **A new code every twelve hours.**
- **A role.** It decides which pages exist for them and which functions the database lets them call. To everybody else, `/admin` is a page that doesn't exist.

| Role | For | Can |
| --- | --- | --- |
| **Owner** | One or two people | Everything, including prices, staff and how long things are kept |
| **Safety lead** | The safeguarding lead and deputy | Cases, evidence, suspensions, appeals, contact details, Support, the audit log |
| **Moderator** | People who answer reports | Reports, evidence, photographs, identity checks, warnings |
| **Support** | People who answer questions | Support requests, and what a member's account says |
| **Finance** | Bookkeeping | Revenue, prices and refunds |
| **Analyst** | Reporting | Totals, and no member at all |

Give each person the narrowest role that lets them work. Remove them the day they leave: it takes effect at once.

**Private things need a reason.** To open evidence, look at photographs in a case, see an email address or date of birth, or act on an account, they write why. The reason, the person and the time go into the audit log, which outlasts the account. So leave names out of reasons.

**Nobody can browse conversations**, not even the owner. Staff see a message only when a check stopped it or somebody reported it.

**Nobody can act on themselves**, and whoever made a decision can't decide the appeal.

## Who can see what

Each query runs as the person who asked, with their rights, and PostgreSQL's row-level security decides which rows exist for them. If a page had a mistake in it, the database would still say no.

- A member can read their own records, and other people only through functions that apply every setting: who may see a photograph or a section, blocks, incognito, pauses, and how precisely a place is shown.
- Somebody who is blocked, hidden or gone looks the same as somebody who never existed.
- Staff read through a third set of rights, limited by role and by column. Sealed text, dates of birth and email addresses aren't among the columns.
- The server's own work, such as counting attempts, fetching a picture after the check, or deleting old records, uses a fourth.

`tests/db/privileges.test.ts` writes down every table and function each of them may use, and fails when that changes without somebody meaning it to.

## Messages and other private words

Encrypted with AES-256-GCM before they reach the database: messages, private notes, copies kept as evidence, and the addresses of people who write in from outside. Each conversation has a key of its own, made from `APP_ENCRYPTION_KEYS`, so text can't be moved from one to another unnoticed.

A copy of the database without that key shows who talked to whom and when, but not what they said.

Live updates carry no content. They say that something changed, and the page then asks for it in the ordinary way.

Emails to members never include a message, and by default don't say what they're about.

## Photographs

- An uploaded picture is opened and drawn again from its pixels. Where and when it was taken, the camera, and anything hidden in the file are gone.
- Only common picture formats up to 10 MB are accepted, whatever the file claims to be.
- They're in private storage without public addresses. The server fetches one only after checking who is asking, every time.
- Pictures in messages arrive covered. One that opens once is served for 30 seconds, and its file is deleted a day later unless it's been reported.
- Fingerprints find the same picture on another account, and stop one that was taken down from coming back.

Nothing can stop a screenshot, and the app says so.

## What a page may do

Each page has a security policy with a code that changes on every visit. A script without that code doesn't run, so words that somebody manages to slip into a page stay words. Pages can't be shown inside another site, and send nothing anywhere but here and, in live use, to Supabase.

This is why every page is built for each visit. Preparing pages in advance would be slightly faster, but a prepared page can't carry a code that changes.

There are no trackers, no advertising and no outside scripts. Member pages and the administration tell search engines to stay away, in three different ways.

The site also tells browsers to use only https for two years, **on every subdomain too**. Don't put anything on a subdomain of the same address that doesn't have it.

## Repeated attempts

Counted in the database, so the limits hold however many servers there are. Addresses are stored as keyed hashes, never as they are.

| What | Limit |
| --- | --- |
| Signing in | 10 for one account from one place, 100 for one account from anywhere, 30 from one place, all in 15 minutes |
| Checking an emailed code, or one from the app | 8 in 15 minutes |
| Asking for a code | 4 in 15 minutes |
| Registering | 8 an hour from one place |
| Likes | 20 a minute, and a daily number that depends on the membership |
| Messages | 12 in 15 seconds |
| Uploading photographs | 30 an hour |
| Downloading everything | 3 a day |

The rest are in `src/server/rate-limit.ts`. They depend on knowing the visitor's address, which the host has to pass on: see [DEPLOYMENT.md](DEPLOYMENT.md).

They don't stop a flood of traffic from many places. Your host has to do that: on Vercel, look at the Firewall settings before launch.

## Secrets

Nothing secret is in the repository, and none of it reaches a browser. A build fails if code that uses a secret is pulled into a page.

| Name | Protects | If it leaks |
| --- | --- | --- |
| `APP_ENCRYPTION_KEYS` | The text of messages, notes and evidence | Whoever also has the database can read them. Add a new key, and see [If something leaks](#if-something-leaks) |
| `APP_SECRET` | Sessions, recovery codes, and the list of addresses that may not return | Change it. Everybody is signed out |
| `SUPABASE_SECRET_KEY` | Accounts and photographs | Make a new one and delete the old one, at once |
| `DATABASE_URL` | Everything in the database | Change the password in Supabase, at once |
| `CRON_SECRET` | Starting scheduled jobs | Change it. The jobs do no harm when they're run too often |
| `RESEND_API_KEY` | Sending email as Escarla | Change it, and look at what was sent |

[Looking after it](DEPLOYMENT.md#looking-after-it) says how to change each one.

**The accounts behind the service matter as much as the software.** Whoever can open Supabase, Vercel, Resend, the code repository or the company that sold you the domain can get round everything on this page. Give two people access to each, no more, with two-step sign-in and passwords of their own.

## What is written down

**The audit log** records what staff did, to what, when and why. Every entry carries a code calculated from the one before, so changing or removing one shows. An owner or safety lead can check the whole chain under **Audit log**. It's kept for six years.

After somebody deletes their account, the only trace of them in it is a random number that no longer leads anywhere.

**Account activity** is for the member: when they signed in, from what kind of device, and changes to their security. It's kept for 180 days.

**The server's own log** gets errors, with a reference the member also sees. It never gets message text or passwords. An error can contain part of the record it was about, so limit who reads the log, and don't keep it for long.

## What a thief could do

| Somebody has | They could | They couldn't |
| --- | --- | --- |
| A member's password | Sign in, unless two-step sign-in is on | Get past two steps |
| A phone that's signed in | Use the account until the owner ends that session from another device | Change the password or address, download the data, or delete the account |
| The token from a live page | See the account's own email address, end its sessions, start changes that need its mailbox | Open a page, or read a message or a photograph |
| A copy of the database | See profiles, email addresses, dates of birth, who likes and talks to whom, and what people wrote in reports and to Support | Read messages, notes, evidence or passwords |
| The database and `APP_ENCRYPTION_KEYS` | Read everything but passwords | |
| A colleague's password | Nothing in the administration without their second step | |
| A colleague's signed-in computer | What their role allows, until twelve hours after their last code. Every look is recorded | Browse conversations |

That a person is on a dating site is private in itself, and so are the people they look for. Treat a leaked database as serious even though the messages in it are sealed.

## Known limits

- **When a session is ended from another device**, a page that's already open there still hears that something changed, for up to an hour. It can't fetch what.
- **An authenticator code can be used twice** within its short life. That is how Supabase works.
- **A deleted record survives in backups** until they expire.
- **The audit log gives away a careless change, not a thorough one.** Whoever has the whole database could calculate every code again, or cut off the newest entries. A copy of the newest entry, kept somewhere else each day, would show that too.
- **What people write in reports and to Support isn't sealed** the way messages are. It relies on the database's own access rules, and on Supabase encrypting its disks.
- **Encrypted text isn't rewritten with a new key** when you add one. Old text keeps opening with the old key.
- **The search for duplicate pictures** compares with every picture. That's fine for tens of thousands, and needs an index of its own beyond that.
- **One database query may take 15 seconds.** On very large tables, the job that deletes old records may need to work in smaller steps.
- **In the demonstration** staff don't need two steps, anybody can enter as anybody, and passwords are public. That's why it refuses to run with real people in its database.

## Before launch

- [ ] **A penetration test** by an outside company, with somebody trying each role. Fix what it finds, and have it checked again
- [ ] A data protection impact assessment. A service like this needs one before it starts
- [ ] Every setting in [DEPLOYMENT.md](DEPLOYMENT.md#2-change-four-settings-by-hand), checked by a second person
- [ ] A copy of `APP_ENCRYPTION_KEYS` in a vault that two people can open
- [ ] Backups of the database and the photographs, and one restore that worked
- [ ] Alerts for errors, for scheduled jobs that stop, and for a sudden rise in failed sign-ins
- [ ] A firewall and flood protection at the host
- [ ] An address where strangers can report a weakness, named in `/.well-known/security.txt`, and somebody who answers
- [ ] Automatic notices about weaknesses in the packages this uses, and a day each month for updates

## If something leaks

1. **Close the door.** Change the secret, end sessions, or take the site offline at your host.
2. **Keep the evidence.** Don't delete logs or restore over the top.
3. **Work out who is affected.** The audit log, account activity and your host's logs are the places to look.
4. **Tell the Information Commissioner's Office** within 72 hours of finding out, unless the people concerned are very unlikely to be harmed. For a dating service, assume that they could be.
5. **Tell the members concerned** without delay when the risk to them is high. Say what happened, what they can do, and whom to ask. Think about people who share a home or an inbox with somebody who doesn't know they're here.
6. **Write down** what happened and what you decided, even when you don't have to report it.

To end every session at once, run `delete from auth.sessions;` in Supabase's SQL editor. Changing `APP_SECRET` does the same, but recovery codes stop working too, and the list of addresses that may not return is forgotten.
