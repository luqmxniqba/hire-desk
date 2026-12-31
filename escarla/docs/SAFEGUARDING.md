# Keeping people safe

What the team does when something is wrong. Everybody who answers reports should read all of it before their first shift.

**This is a draft.** It was written with the software, to match what the software does. A safeguarding professional and a solicitor have to go through it before real people join.

- [Somebody has to be reachable](#somebody-has-to-be-reachable)
- [How something reaches you](#how-something-reaches-you)
- [How fast](#how-fast)
- [Working on a case](#working-on-a-case)
- [Emergencies](#emergencies)
- [Intimate pictures](#intimate-pictures)
- [When somebody may not be who they say](#when-somebody-may-not-be-who-they-say)
- [Decisions about an account](#decisions-about-an-account)
- [Telling the authorities](#telling-the-authorities)
- [What is kept](#what-is-kept)
- [Looking after the people who do this](#looking-after-the-people-who-do-this)
- [Records you have to keep yourselves](#records-you-have-to-keep-yourselves)
- [What the software doesn't do](#what-the-software-doesnt-do)
- [Before the first member joins](#before-the-first-member-joins)

## Somebody has to be reachable

Appoint a **safeguarding lead** and a deputy, by name. One of them can be reached by phone at any hour, every day of the year. Give both the role **Safety lead** under **Staff**.

You need at least three people in all. An appeal, and a second look at a report, always goes to somebody who wasn't involved the first time.

The software tells people by email. Email doesn't wake anybody, so set `SAFETY_ALERT_EMAIL` to the address your on-call service gives you, one that rings a phone. The email carries a reference and a link and never says what it's about.

| What happened | Who is told | How often |
| --- | --- | --- |
| An emergency is reported, or a case becomes one | The owner, the safety leads, whoever has the case, and the on-call address | At once, then every half hour until somebody takes it |
| Somebody writes again about an emergency, or answers an identity check we asked for | The same people | At once |
| Somebody asks for an intimate picture to come down | Everybody who works on cases | At once |
| It's still up, and less than a day is left | The same people, and the on-call address | Every six hours |

This needs the scheduled job `emergencies` to run every ten minutes: see [Scheduled work](DEPLOYMENT.md#scheduled-work).

## How something reaches you

| From | Where you find it |
| --- | --- |
| A member, from the menu on a profile, photograph or message | **Cases** |
| Somebody without an account, through the contact form | **Cases**, marked "Sent through Support" |
| A question to Support that turns out to be about safety | **Cases**, once Support presses **Pass to the safety team** |
| The checks on messages, which stop one before it arrives | **Held messages** |
| The checks on behaviour: a great deal done in a short time, the same message to many people, a photograph that's on another account, a picture that was taken down before, wording in a profile | **Alerts** |
| A new photograph | **Photographs**. Nobody else sees it until a person approves it |
| An identity check the specialist couldn't decide | **Identity checks** |
| Somebody who thinks we were wrong | **Appeals** |

The checks only stop a message or point something out. They never limit an account or decide anything.

They read English and Spanish. They stop messages that offer or ask for paid arrangements, ask for money or bank details, threaten somebody, or suggest that the writer is under 18. They ask the writer to think again about investments, links, and moving to another app early on.

## How fast

These are the targets for starting, and members can read them on the public [reporting page](../content/legal/en/reporting.md).

| Kind | What's in it | Start within | What the software has already done |
| --- | --- | --- | --- |
| **Emergency** | Someone in danger, possibly under 18, coercion or trafficking | 1 hour | Limited the account, if the report came from a verified member or somebody connected to them |
| **Urgent** | Intimate images, paid arrangements, scams, unwanted sexual images, harassment, hate | 12 hours | Nothing to the account |
| **Routine** | Everything else | 48 hours | Nothing to the account |

An emergency report from a stranger doesn't limit an account by itself, because that could be used against somebody. It still alerts the team.

## Working on a case

Reports about the same person gather in one open case. A graver report raises it. A request to take down an intimate picture always has a case of its own.

1. **Take the case**, so nobody else assumes it's being handled.
2. **Read the report.** The page says who it's about, earlier decisions, alerts and other cases about them.
3. **Open the evidence** only if you need it. You're asked why, and your name, the reason and the time are recorded. Pictures stay blurred until you choose to look.
4. **Write to whoever reported it** if you need to know more. Members read it in Support, after signing in. Somebody without an account gets the whole message by email, so leave out anything that could put them at risk if another person sees it.
5. **Decide**, and act: see [Decisions about an account](#decisions-about-an-account).
6. **Add notes as you go.** Write what you saw, who you spoke to and when. Somebody else may have to carry on from them.
7. **Close it**, saying what was found and decided. Whoever reported it is told that it has been looked at, and not what was decided.

Never tell the person reported who reported them, and don't let your wording give it away.

A report from outside doesn't say which account it's about. Find the member under **Members**, copy the address of that page, and use **Say who it's about** in the case.

**If somebody writes after a case is closed**, it opens again, and whoever closed it can't take it, close it or answer. A colleague looks afresh, within five working days.

## Emergencies

The case shows the first steps in red. Do them in order. Only the owner or a safety lead can close an emergency.

### Somebody could be hurt now

1. Call 999 before anything else. Say what you know, and give the reference of the case.
2. Take the case.
3. Write to whoever reported. Ask only what the emergency services need: where, who, and what is happening.
4. Add a note: who you spoke to, when, and the incident number.
5. Tell the safeguarding lead by phone.
6. Under **The authorities**, use **Say who was told**. It keeps everything about the person for a year.

If you're not sure whether it's serious enough, call.

### Somebody may be under 18

1. If the account isn't limited yet, limit it, or ask a safety lead to. Leave it that way until their age is settled.
2. Never ask for a document yourself. If you aren't certain, use **Ask for an identity check**.
3. If a child may have been contacted or harmed, treat it as somebody in danger, and tell the safeguarding lead now.
4. If they are under 18, close the account. The member who reported it did nothing wrong: tell them so.

### A sexual image of a child, or somebody grooming one

1. If a child is in danger now, call 999.
2. Stop looking. Take the picture or message down from the case, with every copy.
3. Never copy, download, photograph or forward it, not even to a colleague.
4. Tell the safeguarding lead at once, by phone. They report it to the [National Crime Agency](#the-national-crime-agency).
5. Close the account. Don't tell the person that it has been reported.

### Coercion or trafficking

1. If somebody is at risk now, call 999.
2. Don't contact the person who was reported. It could put somebody else in danger. For the same reason, think before you limit an account that a victim may be watched through, and ask the safeguarding lead.
3. Tell the safeguarding lead, who decides about the police and the Modern Slavery & Exploitation Helpline (08000 121 700, at any hour).
4. Keep everything. Don't remove pictures or messages until the safeguarding lead agrees.

### Any other emergency

Take the case, tell the safeguarding lead by phone, and write down what you did and when.

## Intimate pictures

By law, an intimate picture that somebody in it never agreed to has to be gone **within 48 hours** of being told about it by that person, or by somebody acting for them ([Online Safety Act 2023, section 10](https://www.legislation.gov.uk/ukpga/2023/50/section/10), as changed by [section 100 of the Crime and Policing Act 2026](https://www.legislation.gov.uk/ukpga/2026/20/section/100), in force since 29 June 2026). They don't need an account.

The clock starts when they press send. The case and the list of cases show how long is left.

1. **If anybody in it could be under 18**, follow [the steps for that](#a-sexual-image-of-a-child-or-somebody-grooming-one) instead.
2. **Take it down first**, then investigate. Use the button in the case, because that is what stops the clock and tells whoever asked. Every copy on Escarla comes down too, and nobody can upload it again.
3. **If they didn't attach the picture**, the case shows the member's photographs, covered. If it was sent in a message, ask whoever received it to report it there, with the three dots beside it.
4. **Write to the person affected the same day.** Give them the Revenge Porn Helpline (0345 6000 459) and [StopNCII.org](https://stopncii.org), which stops the picture spreading to other sites.
5. **Then look at the account** of whoever put it there. Sharing somebody's intimate picture without their consent is a crime.

It stays only if it isn't an intimate picture, or if whoever asks isn't in it and isn't acting for somebody who is. Write and tell them why. The case can't be closed until you have.

If they think you're wrong, somebody else looks again within 24 hours.

If whoever put it up appeals and wins, the photograph goes back and can be uploaded again. Whoever asked for it to go isn't told by the software, so write to them first.

## When somebody may not be who they say

Use **Ask for an identity check**, beside their name in a case or on their page.

- Their earlier check stops counting at once. They're out of Discover, and can't like or write to anybody, until there's an answer.
- They're told that we need to be sure of their age and identity, and not that anybody reported them.
- They can do it even while their account is limited. The answer goes into the case, and the team is told.

| Answer | What happens | What you do |
| --- | --- | --- |
| Over 18, and the face matches | They're verified again. A limit stays until the case is closed | Close the case if that settles it |
| Under 18 | The account stays limited | Close the account |
| Unclear, or the face doesn't match | It waits under **Identity checks** | Decide it. A "no" lets them try again |

You never see a document, and neither do we: only the answer. The button is there only when an identity-check company is connected.

A verified badge says that somebody showed a specialist a document that matched their face. It doesn't say that they are safe, and nobody on the team should suggest that it does.

## Decisions about an account

| Decision | What it does | Who may |
| --- | --- | --- |
| Take down a photograph or a message | Nobody sees it any more. The copy kept as evidence stays | Moderator, safety lead, owner |
| Warning | They can carry on. It stays on their record | Moderator, safety lead, owner |
| Limit | They can read and contact Support, but not like, write or be introduced | Safety lead, owner |
| Suspend | They can't use Escarla until the day you choose | Safety lead, owner |
| Close | They're signed out everywhere, and can't come back with the same email address | Safety lead, owner |

The member always reads what happened, which rule it broke, and how to appeal. Write in the language they use, which the form tells you.

An appeal goes to somebody who didn't make the decision, and should be answered within five working days. Say what you found either way. If we were wrong, say so and lift it.

Nobody can decide about their own account. Only the owner can act on a colleague's.

Threats, exploitation, anything involving a child, and asking for or offering payment for sex normally mean that the account is closed the first time. The [community guidelines](../content/legal/en/community.md) say so in public.

## Telling the authorities

### The police

Call 999 when somebody could be hurt. For something that isn't happening now, call 101. Give them the reference of the case, and write their incident number in it.

**When the police ask us** for something, the request should come from an official address and say which law it relies on. Call back through the force's public number to check that it's real. The safeguarding lead or the owner decides, sends only what was asked for, and writes in the case what was sent, to whom and why. If a life may be at risk, answer straight away and do the paperwork afterwards.

### The National Crime Agency

A service like this one has to report child sexual abuse content to the National Crime Agency ([Online Safety Act 2023, section 66](https://www.legislation.gov.uk/ukpga/2023/50/section/66), in force since 7 April 2026). [The regulations](https://www.legislation.gov.uk/uksi/2026/268/made) say how.

**Before launch**, register the company on the agency's reporting portal. You name an administrator, an emergency contact and the people who may send reports. They must not share a sign-in.

| How bad | Report it |
| --- | --- |
| A child's life is in danger, or serious harm is about to happen | Immediately, and call 999 |
| A child is at risk soon | As soon as you reasonably can |
| Anything else | Without undue delay |

Send a first report with what you have, and the rest afterwards.

| They ask for | Where it is |
| --- | --- |
| What it was, when, and how it was found | The case, its history, and **Open the evidence** |
| Name shown, date they joined, address of the profile | The member's page |
| Email address and date of birth | The same page, **Show email and date of birth** |
| Who they were in touch with, and whole conversations | On no page. A developer has to get them from the database |
| Phone number, home address, IP addresses, exact location | We don't have them, only the town or area they chose. Say so |

Only the safeguarding lead may save a picture, only to attach it to the report, and deletes it straight afterwards. Ask your solicitor to confirm who may do this and how.

**Afterwards**, open the case and use **Say who was told**, with the reference they gave you. Nothing about that person is deleted for a year, even if they close their account, and the reference is kept for five years. Don't tell the person that they've been reported.

## What is kept

| | |
| --- | --- |
| A report about a message | A sealed copy of it and up to 12 messages around it, even if the conversation is deleted |
| A report about a photograph | The photograph, even if its owner removes it |
| An intimate picture we took down | Out of everybody's sight for 90 days, for an appeal or the police, and then deleted |
| A code made from that picture | Five years, so that it can't come back. The picture can't be rebuilt from it |
| A case and its evidence | Two years after it closes |
| Everything about somebody we reported to the authorities | At least a year from the day they were told |

An account with an open emergency isn't deleted, even if its owner asks. The owner can change most of these periods under **Retention**, and never below what the law asks for.

A conversation goes when either person's account does. There's one exception: while everything about somebody is being kept, because of an open emergency or a report to the authorities, their conversations stay too. They're sealed, without the name of whoever left, and nobody can open them from the administration. A developer gets them out if the police need them.

In every other case only the sealed copy in the report is left. If you think you'll need more than that, tell the authorities and record it before you close the case.

## Looking after the people who do this

- Train people before they start: what each kind of report looks like, this document, and how to talk to somebody who is frightened.
- Don't look twice. Pictures are blurred for that reason.
- Limit how long anybody spends on the worst reports in one day, and never leave one person alone with them.
- Give the team somebody outside the company to talk to, and time to do it.

## Records you have to keep yourselves

The Online Safety Act asks for more than software. Before launch, and again every year or when something important changes, write down:

- an illegal content risk assessment, covering each kind of illegal content the Act lists
- a children's access assessment
- what you decided to do about each risk, and why
- who in the company is responsible

Ofcom's [guidance for dating services](https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/dating-and-social-discovery-know-the-online-safety-risks-rules-and-how-to-comply) is the place to start. **Figures** has the number of cases, how soon each was looked at, and how long it took to settle them.

Also check the helplines in `src/lib/helplines.ts` twice a year. They were last checked in December 2026.

## What the software doesn't do

- It doesn't call anybody. It sends email, and your on-call service has to ring the phone.
- It doesn't contact the police or the National Crime Agency. A person does.
- It has no button that hands over everything about somebody.
- It isn't connected to the lists of known pictures kept by other organisations, such as StopNCII or the Internet Watch Foundation. It recognises only what was taken down here.
- It can't tell what a picture shows. A person approves each profile photograph, but nobody sees a picture in a message unless it's reported.
- The message checks are simple rules in two languages. They miss things, and sometimes stop something harmless.
- It doesn't read replies to its emails. The emails say so, and lead back to the contact form.
- If two people report the same member in different ways, one from outside, there can be two open cases. Each shows the other.

## Before the first member joins

- [ ] A safeguarding lead and a deputy are named, trained and reachable
- [ ] The on-call address rings a phone, and somebody has tested it at night
- [ ] At least three people can decide cases and appeals
- [ ] The company is registered with the National Crime Agency's portal
- [ ] The risk assessments are written and signed
- [ ] A solicitor and a safeguarding professional have approved this document
- [ ] The team has practised: on the staging site, report one invented member for each kind of emergency, and one intimate picture through the contact form, and see how long everything takes
