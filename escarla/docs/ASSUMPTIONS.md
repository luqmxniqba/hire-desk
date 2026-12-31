# Decisions made along the way

The brief left room in places, and somebody had to choose. These are the choices that shape the product, why they were made, and where to change them. None of them is final.

The first table has the ones most worth a second look by you.

- [Please look at these first](#please-look-at-these-first)
- [Joining and meeting](#joining-and-meeting)
- [Membership](#membership)
- [Privacy](#privacy)
- [Safety](#safety)
- [Writing help](#writing-help)
- [How it looks and sounds](#how-it-looks-and-sounds)
- [How it's built](#how-its-built)
- [Numbers you can change](#numbers-you-can-change)

## Please look at these first

| We decided | Because | If you disagree |
| --- | --- | --- |
| **Everybody has their identity and age checked before they can like, write or be seen.** It's free on every membership | It's the strongest promise in the brief, and what online safety law is moving towards | Each check costs you money, also for people who never pay. Your margins need to allow for it |
| **"Unlimited likes" means 100 a day** | The brief asks for unlimited likes with anti-spam controls. The page says "within anti-spam limits" | Change `daily_likes` in `app.plans` |
| **Messages are free for everybody** who has a connection | Paying to answer somebody feels like the sites this wants to leave behind | Premium adds translation and messages that delete themselves |
| **A person looks at each new photograph** before others see it | Stolen, sexual or childish pictures are the most serious thing that can go wrong early on | `photo_review` in `app.settings` can be `automatic`: then only likely copies wait |
| **Messages aren't end-to-end encrypted** | Scams couldn't be caught, and reports couldn't be looked into | [SECURITY.md](SECURITY.md#messages-and-other-private-words) says what that means |
| **Generosity isn't a feature.** Nobody can say what they would give or expect | The brief mentions generosity, but also rules out rates, offers and expectations. A field for it would quickly become a price | People can write about what they value in their own words |

## Joining and meeting

- **Nine short steps**, saved one at a time, and then the identity check. Nobody is asked about income, wealth or their address, and a job is optional.
- **The date of birth is asked early** and can't be changed once the identity check has confirmed it. Somebody under 18 can't go on, and trying again with another date is noticed.
- **Gender** has four answers, one of them in the person's own words. Agreeing to use this, and whom somebody hopes to meet, is asked separately, because the law treats it as sensitive.
- **Two ways to look at people**: a gallery, and one person at a time.
- **How well two people fit is said in words, with the reasons.** A percentage would claim a precision nobody has.
- **Standard shows 30 new people a day.** It makes room for Premium, and people look more closely at fewer.
- **The order can be plain.** Whoever doesn't want a personal order sees people by who was here last.
- **Passing on somebody can be undone**, and ending a connection never has to be explained.

## Membership

- **Yearly prices are a fifth lower**: £384 for Premium and £768 for Elite. The brief gave only the monthly ones.
- **Prices in euros** are £39.99 and £79.99 turned into round numbers, €45.99 and €91.99.
- **What Elite adds without selling access to people**: incognito, private notes, Places (ideas for a first meeting), and an earlier answer to general questions. Safety reports are never sorted by membership.
- **Cancelling takes two steps**, under Settings, and is confirmed by email. Nobody has to ring or explain.
- **The new British rules on subscriptions are built in**: reminders before a renewal, 14 days to change your mind at the start and at each yearly renewal, and an explicit yes before paying. A solicitor still has to check them.
- **A new price only applies to new memberships.** Everybody else keeps what they agreed to.

## Privacy

What a new member starts with:

| | |
| --- | --- |
| Place | Their city or area. They can show only the region or country. Coordinates are rounded, and nobody sees a map |
| Distance, and "here recently" | Off |
| Read receipts | Off |
| Typing indicator | On, and only for connections |
| Emails | A new connection, and their membership. Nothing about dating in them, not even in the subject |
| Personal order, and writing help | On, each with its own switch |

- **We don't store IP addresses.** Limits on repeated attempts use a keyed hash that can't be turned back.
- **We keep the answer of an identity check**, never the document, the photograph or the number on it.
- **Deleting an account takes 30 days**, so that somebody else with the phone can't do it for good. Then it's gone, except what the law requires.
- **Everything has a period** after which it's deleted, and the privacy policy reads those periods from the same settings.

## Safety

- **Nobody is suspended by software.** Checks can pause a message or raise an alert. A person decides.
- **There's one precaution**: when a checked member reports an emergency, such as a possible child or somebody in danger, the account is limited at once until a person has looked.
- **Checks in messages follow written rules**, not a model, so each one can be explained and works without any provider.
- **Reports are open to everybody**, also to people without an account, and are never shared with the person they're about.
- **An appeal goes to somebody else**, within five working days.
- **An intimate picture shared without consent** is out of sight the moment a reviewer agrees. The law allows 48 hours, and staff see how many are left. Its fingerprint is kept for five years, so that it can't come back.
- **A checked identity isn't praise.** Wherever it's shown, it says that it can't tell you what somebody is like.

## Writing help

- **It suggests, and people send.** There are no invented members, no automatic conversations and nobody's voice is imitated.
- **It respects both people.** Whoever switches it off also keeps their words out of what others ask for.
- **Everything works without it.** Without a provider, members get simple ideas from written rules, and translation isn't offered.
- **Staff can have a case summed up.** It's marked as a suggestion, and never recommends what to decide.

## How it looks and sounds

- **Two typefaces**: Noto Serif Display for headlines and Hanken Grotesk for everything else. Both are free to use and served from here, so no outside company sees who visits.
- **Your six colours**, with a few darker and lighter steps of each for text, because gold and taupe on ivory are too faint to read. Gold is only for fine lines and small marks.
- **Nearly square corners and thin lines** instead of cards with shadows.
- **The photographs were generated**, for the public pages and for the fictional members. They show nobody real, but plan a shoot of your own before you advertise.
- **No numbers of members, quotes or awards**, because there aren't any yet.
- **Plain words.** In Spanish it says "tú" and avoids guessing the reader's gender.

## How it's built

- **Two modes.** A demonstration that needs nothing at all, and the real service, which refuses to start until it's complete. They can't be mixed.
- **Supabase for accounts, the database, photographs and live updates**, and our own server for the rest. A browser never talks to the database.
- **Our server sends every email itself**, so that they're all in the member's language and discreet.
- **The administration is in English**, and separate from the members' app.
- **It installs like an app** from the browser. There are no versions for the app stores, which have rules of their own for dating.
- **Notices arrive in the app and by email.** There are no push notifications: they show on locked screens, and need more thought for a discreet service.

## Numbers you can change

| | Now | Where |
| --- | --- | --- |
| Prices and offers | £39.99 and £79.99 a month | Administration, **Prices and offers** |
| What each membership includes | 10 or 100 likes, 6 or 10 photographs, and so on | `entitlements` in `app.plans` |
| How long things are kept | From 60 days to seven years | Administration, **Retention**. Some have a legal minimum |
| When a report has to be looked at | 1 hour, 12 hours or 48 hours | `report_response_hours` in `app.settings` |
| How long an identity check lasts | Two years | `verification_valid_days` in `app.settings` |
| How long somebody has to take back a deletion | 30 days | `deletion_grace_days` in `app.settings` |
| When a reminder is sent before a payment | 7 days monthly, 21 days yearly | `reminder_lead_days` in `app.settings` |
| How often staff give a new code | Every 12 hours | `codeHours` in `src/server/staff.ts` |
| Limits on repeated attempts | See [SECURITY.md](SECURITY.md#repeated-attempts) | `src/server/rate-limit.ts` |

The published documents read the periods and deadlines from the same places, so changing one changes what they say. Tell members before you change something they agreed to.
