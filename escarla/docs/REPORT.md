# Implementation report

31 December 2026. What is finished, what only shows how it would work, and what is missing before launch.

- [In short](#in-short)
- [What works](#what-works)
- [What is simulated](#what-is-simulated)
- [The brief, part by part](#the-brief-part-by-part)
- [Before real people can join](#before-real-people-can-join)
- [How it was tested](#how-it-was-tested)
- [Known limits](#known-limits)
- [What to do first](#what-to-do-first)

## In short

| | |
| --- | --- |
| **Works** | The public site, the members' app and the administration, in English and Spanish, with their own database, access rules and tests. Everything on the screens does something real: nothing is a picture of a feature |
| **Simulated** | Identity checks and payments. Both are complete up to the point where an outside company takes over. The people, their photographs and the figures are fictional and say so |
| **Missing** | A registered company, legal review, an identity-check company, a payment company that agrees to the business, trained people who answer reports, and an outside security test |

**It isn't ready for real people**, and the software keeps it that way: without the two outside companies, nobody can be verified or charged in the live service.

It hasn't been put online anywhere, and it has never been connected to a real Supabase project, Resend, Vercel or an AI provider. Everything that touches them was tested against Supabase running on a developer's machine and stand-ins for the others.

## What works

**Public site.** Homepage, membership and prices, safety centre, 18 help articles with search, contact form, six legal drafts. Prepared for search engines, which never see anything about members.

**Joining.** Email and a code, then nine short steps that save as you go, then the identity check. Consent to use sensitive answers is separate and can be withdrawn. Somebody who gives an age under 18 can't go on.

**Meeting people.** A gallery, and one person at a time. Filters, reasons why two people fit, likes, favourites, passing and undoing it. Profiles with several photographs, and an audience for each photograph and each section.

**Messages.** Live, with pictures that arrive covered, pictures that open once, read receipts for people who both want them, archiving, messages that delete themselves, blocking and reporting. Messages that ask for money, push somebody elsewhere or look like a scam are questioned, marked or held for a person.

**Membership.** Three memberships, monthly and yearly, in pounds and euros, with offers, a payment history, cancelling, refunds, 14 days to change your mind, and reminders before a renewal.

**Privacy and security.** Incognito, visibility, approximate places, discreet emails, two-step sign-in with recovery codes, devices and activity, pausing, deleting, downloading everything, and a period after which each kind of record goes. See [SECURITY.md](SECURITY.md).

**Safety.** Reports from members and from people without an account, cases with deadlines, emergencies that reach staff at once, appeals decided by somebody else, copies of pictures found, intimate pictures taken down within the legal deadline and kept from coming back, and records for the police and the National Crime Agency. See [SAFEGUARDING.md](SAFEGUARDING.md).

**Administration.** Members, cases, photographs, identity checks, alerts, appeals, support, memberships, refunds, prices and offers, figures, staff and six roles, an audit log that shows if it was changed, retention, and the state of the system.

**Writing help.** Tips for a profile, ideas for a first message, translation, and summaries of a case for staff. It suggests, and a person decides.

**On a phone.** Its own navigation, installs like an app, a page for when there's no connection, and quick on a slow one.

## What is simulated

| | In the demonstration | In the live service, today |
| --- | --- | --- |
| **Identity and age checks** | A page where you choose the outcome | Closed. Connect a company: [Identity checks](DEPLOYMENT.md#identity-checks) |
| **Payments** | Accepted at once. No card is asked for | Closed. Connect a company: [Payments](DEPLOYMENT.md#payments) |
| **Members, their words and photographs** | 31 fictional people, each one labelled. The photographs were generated | Only real people. Demonstration data is refused |
| **Conversations** | Written in advance between fictional people. Nobody answers by itself | Only between real people |
| **Figures for the business** | Invented, under the heading "Sample figures" | Counted from what happens |
| **Email** | Shown on the page | Sent through Resend. Tested against a stand-in, never the real one |
| **Writing help** | Simple ideas from written rules. No translation | The same, until an AI provider is connected. That connection was tested against a stand-in, never the real one |
| **Marketing spending**, for the cost of each new member | Invented | Typed in by staff each month |

## The brief, part by part

"Done" means that it works in the demonstration and, where it makes sense, against a real Supabase on a developer's machine.

| | State | What to know |
| --- | --- | --- |
| 1 Product vision | Done | |
| 2 Brand and design | Done | Your six colours, with darker and lighter steps for text that has to be readable |
| 3 Homepage | Done | Generated photography. Plan your own before you advertise |
| 4 Joining | Done | The identity check at its end is simulated |
| 5 Discovery | Done | How well people fit is said in words, not as a percentage |
| 6 Profiles | Done | |
| 7 Messages | Done | Encrypted in the database, not end to end |
| 8 AI | Done, not connected | Finding copied pictures, warning about scams and suggesting people work without AI, by rules that can be explained. In Support, help articles are suggested by a search |
| 9 Membership | Done, payments simulated | "Unlimited" likes are 100 a day |
| 10 Privacy | Done | |
| 11 Trust and safety | Done | Needs trained people to work at all |
| 12 Member dashboard | Done | |
| 13 Administration | Done | English only. All twelve figures you asked for are there |
| 14 Architecture | Done | Next.js, React, TypeScript, Tailwind, PostgreSQL and Supabase. The components are our own, built the way shadcn/ui does it. Framer Motion is now called Motion |
| 15 Database | Done | 58 tables in 11 migrations, with row-level access rules on every one |
| 16 Languages | Done | Two languages and two currencies. Only the United Kingdom is open. See [INTERNATIONALISATION.md](INTERNATIONALISATION.md) |
| 17 Mobile | Done | Tested in a browser that imitates a phone, not on a real one. No push notifications, and no versions for the app stores |
| 18 Legal | Drafts | Every document says that it needs a lawyer. The software can't make the service lawful by itself |
| 19 Building it | Done | Deployment is described, not carried out |
| 20 Quality | Done | [How it was tested](#how-it-was-tested), and what wasn't |

Where the brief left room, the decisions are in [ASSUMPTIONS.md](ASSUMPTIONS.md).

## Before real people can join

Most of this is work for people, not for code. The laws were read in December 2026: have a solicitor check them again.

**The business**

- [ ] Register the company, and fill in its details in `src/lib/company.ts`. The legal pages show every gap in yellow until then
- [ ] Register with the Information Commissioner's Office
- [ ] Check that the name Escarla can be protected, and buy the web address
- [ ] Move the code into [a private repository of its own](DEPLOYMENT.md#before-anything-else)
- [ ] Sort out VAT. The prices shown include it
- [ ] Set the real rate for euros. [How](INTERNATIONALISATION.md#add-a-currency)

**The law**, with a solicitor who knows online safety, data protection and consumer rights

- [ ] Review the six documents, the wording of every consent, and the way memberships are sold, renewed and cancelled, in both languages. New rules on subscriptions start on [1 January 2027](https://www.legislation.gov.uk/uksi/2026/1365/regulation/2/made)
- [ ] Write a data protection impact assessment, before any real data is collected
- [ ] Write the risk assessments that the Online Safety Act asks for: illegal content, and whether children could use the service. Review them every year. Ofcom has [guidance for dating services](https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/dating-and-social-discovery-know-the-online-safety-risks-rules-and-how-to-comply). Its website couldn't be read while this was built, so go through it yourselves
- [ ] Register with the National Crime Agency's [reporting portal](https://www.nationalcrimeagency.gov.uk/who-we-are/publications/803-how-to-register-your-organisation-for-the-child-sexual-exploitation-and-abuse-industry-reporting-portal/file). [Reporting child sexual abuse is a legal duty](https://www.legislation.gov.uk/ukpga/2023/50/section/66)
- [ ] Be sure you can take an intimate picture down [within 48 hours](https://www.legislation.gov.uk/ukpga/2026/20/section/100), on any day of the year
- [ ] Say in the privacy policy how long backups are kept. It doesn't mention them yet

**The people**

- [ ] A safeguarding lead and a deputy, reachable day and night, and at least three people in all. Nobody may decide an appeal against their own decision
- [ ] Training for everybody who reads reports, and support for them. [SAFEGUARDING.md](SAFEGUARDING.md) is a draft: have a professional go through it
- [ ] Somebody who can read and answer in Spanish, or leave Spanish out for now

**The companies**

- [ ] An identity and age check company whose method meets Ofcom's standard. A developer then writes [one connection](DEPLOYMENT.md#identity-checks)
- [ ] A payment company that agrees to the business **in writing**. Stripe [restricts online dating](https://stripe.com/en-gb/legal/restricted-businesses) and has to approve it first. Describe the service exactly as it is. A developer then writes [one connection](DEPLOYMENT.md#payments)
- [ ] Accounts and data protection contracts with Supabase, a host and Resend, in a region your solicitor accepts
- [ ] If you want AI writing help: a contract, and a place for it in the impact assessment

**The technology**

- [ ] Follow [The real service](DEPLOYMENT.md#the-real-service), and have a second person check each step
- [ ] A penetration test by an outside company, and [the rest of that list](SECURITY.md#before-launch)
- [ ] Backups of the database **and** of the photographs, and a restore that has been tried
- [ ] A test with as many people at once as you expect, and alerts when something stops
- [ ] Real phones, above all an iPhone: typing in a conversation, adding a photograph, installing it
- [ ] People who use a screen reader, magnification or voice control
- [ ] Somebody whose first language is Spanish reads all of it
- [ ] A way to hand over everything about one person when the police or the National Crime Agency ask. Today a developer has to put it together

Then start small, with a few hundred people in one city, and with more staff than you think you need.

## How it was tested

These four on 31 December 2026, on the code this report comes with.

| Tests | What they do | Result |
| --- | --- | --- |
| 333 unit tests | Message checks, matching, billing dates, encryption, texts in both languages | All pass |
| 222 database tests | Who may see and do what, trying to get round it, cases, refunds, deletion, and two people doing something at the same moment | All pass, on three kinds of PostgreSQL: built in, ordinary, and Supabase's |
| 104 browser tests of the demonstration | People joining, meeting, writing, reporting, paying, leaving. Staff doing their work. Every page in both languages, checked for accessibility | 84 pass, on a phone and a desktop size. 20 are meant for only one of the two. The same with an ordinary PostgreSQL |
| 11 browser tests of the live service | Joining, signing in, messages, scheduled jobs, and attacks with stolen passwords, tokens and Supabase's public key | All pass, against Supabase on a developer's machine |

Also, in the days before:

- **By eye**: each main page on a phone, a tablet and a desktop, and the Spanish on a phone.
- **Accessibility**: every page checked automatically against WCAG 2.2 AA, without findings, and used with only a keyboard. Automatic checks find only part of the problems.
- **Speed**, on an imitated mid-range phone with a slow connection: the main content appears in 1.1 to 1.5 seconds, and nothing jumps while loading. Measured on the machine it was built on, so a real host adds its own distance.
- **These guides**: the README was followed from the beginning in a fresh copy, moving to a separate repository was tried, and so was adding a third language.
- **Packages**: no known weaknesses on 31 December 2026.

**Not tested**: real phones, people with disabilities, many people at once, the real Supabase, Vercel, Resend or AI services, and anything a professional attacker would try.

## Known limits

- **Sexual or violent pictures aren't recognised by software.** A person looks at each profile photograph. A picture in a message arrives covered, and staff see it only if it's reported.
- **Message checks know English and Spanish.** In other languages they only notice links, numbers and the like.
- **Known pictures from elsewhere aren't recognised.** Only what was taken down here. Services such as StopNCII share lists, and connecting one would be a good next step.
- **Reopening an emergency** doesn't limit the account again. Staff have to do that.
- **Two cases about one person can be open at once** when one came from outside. Each shows the other.
- **Answers to our emails** go to your inbox, not into Support.
- **The figures count staff** as registrations.
- **The demonstration on Vercel**: live updates may arrive late, and pictures that visitors upload can go missing between copies of the server. Neither happens on one ordinary server, or in the live service.
- More on security: [Known limits](SECURITY.md#known-limits).

## What to do first

1. **Look at the demonstration** on your own phone, as a member and as staff. It needs a computer to run on: the [README](../README.md#try-it) says how.
2. **Move the code into a private repository.** Until then, anybody can read how the safety checks work.
3. **Talk to a solicitor, an identity-check company and a payment company now**, all three at once. Their answers take the longest and can change the product.
4. **Decide who the safeguarding lead is.** Nothing else on the list matters as much.
