# Languages, currencies and countries

Three different things, and adding one doesn't add the others:

- **Language** is what somebody reads. They choose it, and it's in the address: `/help` in English, `/es/help` in Spanish.
- **Currency** is what somebody pays in. They choose it too.
- **Country** is where somebody lives. It follows from the place they pick, and it decides whether they may join at all.

Today: English and Spanish, pounds and euros, and only the United Kingdom is open.

- [Add a language](#add-a-language)
- [Change or add texts](#change-or-add-texts)
- [Add a currency](#add-a-currency)
- [Open a country](#open-a-country)
- [What isn't prepared](#what-isnt-prepared)

## Add a language

This was tried with French, to be sure the list is complete. No page or component had to change. With `fr` as the example:

| | Where | What | If you forget |
| --- | --- | --- | --- |
| 1 | `src/i18n/config.ts` | Add `"fr"` to `locales`, and its name, regional form and greeting hours to `localeDetails` | Nothing else starts |
| 2 | `messages/fr/` | Copy `messages/en/` and translate its 18 files | A test fails |
| 3 | `content/legal/fr/`, `content/help/fr/` | The six legal documents and 18 help articles | A test fails |
| 4 | `public/offline-fr.html`, and `languages` in `public/sw.js` | The page shown without a connection | A test fails |
| 5 | `src/server/email/templates.ts` | Import `messages/fr/email.json` and add it to `catalogues` | The type check fails |
| 6 | `src/server/assist/index.ts` | How writing help should write, in `writtenAs` | The type check fails |
| 7 | `src/server/assist/profile-tips.ts` | Worn-out phrases, refusals and first-person openings | The type check fails |
| 8 | `src/server/safety/assess.ts` | **Phrases that scammers use, and the rest of the message checks** | **Nothing tells you** |
| 9 | `app.areas` in the database | Names of places, where they differ. A new migration | English names are shown |
| 10 | `src/features/admin/labels.ts` | The language's name, for staff | Staff see `fr` |
| 11 | `src/app/global-not-found.tsx`, `global-error.tsx` | One line each, for when everything else has failed | They stay in the other languages |

Then run `npm run typecheck` and `npm test`, and look at every page on a phone: some languages need a third more room than English.

**Take number 8 seriously.** Without it, messages in the new language are checked for links, card numbers and phone numbers, but not for what they say. Have somebody who works with fraud or safeguarding in that language write the phrases.

**People matter more than files.** Don't open a language until somebody can read reports, answer Support and decide appeals in it, at any hour for emergencies.

With a third language, translating a draft needs one more choice. Today it goes into "the other language", and with three, somebody has to say which. It's in `translate` in `src/server/assist/conversation.ts`.

## Change or add texts

Everything members read is in `messages/<language>/`, one file for each part of the app. Nothing is written into the pages.

- **Every language has the same keys**, with the same `{values}` and `<tags>`. A test compares them.
- **Plurals** are written out: `{count, plural, one {# photograph} other {# photographs}}`. Some languages have more than two forms.
- **Quotation marks and apostrophes are curly** (“ ” ’). A test rejects straight ones.
- **Spanish** is as spoken in Spain, says "tú", and avoids words that would guess the reader's gender.
- **Legal documents and help articles** are plain Markdown in `content/`, so a lawyer can read and change them. They need the same headings and paragraphs in each language. Words in double braces, such as `{{company}}`, are filled in by the app, from `src/lib/company.ts` or from the settings that drive the system.

The administration is in English only, on purpose: one team, one vocabulary.

## Add a currency

1. Add its code to `currencies` in `src/i18n/config.ts`. The type check then asks for its name in `src/features/admin/labels.ts`.
2. Add its name for members, in `messages/*/settings.json` under `account.currencies`.
3. Add what one unit is worth in pounds to `exchange_rates`. It's only used to add up revenue:

   ```sql
   update app.settings set value = '{"EUR": 0.87, "CHF": 0.93}' where key = 'exchange_rates';
   ```

4. Set its prices in the administration, under **Prices and offers**. Members see the currency once every membership has a monthly and a yearly price in it.
5. Check that your payment provider can charge in it.

The rate for euros in the software is a placeholder. Set the real one before launch, and again now and then.

Members keep the currency and the price they agreed to for as long as their membership runs.

## Open a country

**Get advice first.** Data protection, online safety, age checks, consumer rights and tax are different in each country, and what's here was written for the United Kingdom. None of it has been approved for anywhere yet, the United Kingdom included.

Then, with Ireland as the example:

1. **The country itself**, in `regions` in `src/i18n/config.ts`: currency, time zone, miles or kilometres, emergency number, and the data protection authority. Ireland and Spain are already there, closed.
2. **Its places**, in `app.areas`: a new migration, with names, regions and *rounded* coordinates. Keep to cities and regions that are big enough to hide in.
3. **Who can help**, in `src/lib/helplines.ts`: ring every number before you publish it.
4. **The documents.** The terms, the subscription policy, the privacy policy and the reporting page name British laws, rights and authorities. The authority people can complain to is filled in for each open country, but the rest needs a lawyer there.
5. **The places in the code that still assume the United Kingdom:**

   | What | Where |
   | --- | --- |
   | The emergency number on the public site, in reports and for staff | Every use of `homeRegion`. 112 works in the United Kingdom and in the whole European Union |
   | The time zone for dates and times | `src/i18n/format.ts` and `src/i18n/request.ts`. The greeting already follows the member |
   | Advice that only works here: 101, 159, pressing 55, Ask for Angela | `messages/*/safety.json` and the help articles |
   | Renewals, cancelling and refunds | `src/server/billing/`, and `cooling_off_days` and `reminder_lead_days` in `app.settings` |
   | Reporting to the authorities, and the deadline for intimate pictures | The administration names the National Crime Agency. The periods are in Retention and in `removal_hours` in `app.settings` |

6. **Set `open: true`.** Its places then appear when somebody joins, and the server accepts them. Until then it refuses, whatever a form sends.

What follows from the country without any more work: the currency somebody starts with, the unit for distances, and the hour of the greeting.

Most people look for somebody nearby, so a new country starts empty. Plan how the first few hundred arrive.

## What isn't prepared

- **Languages written from right to left.** The layout uses "start" and "end" rather than left and right nearly everywhere, but `dir` isn't set, and nobody has looked at it.
- **Other scripts.** The typefaces cover European languages written in Latin letters, and names from them. Greek, Cyrillic, Arabic and others are shown in whatever the device has.
- **Different terms for different countries at the same time.** Documents are chosen by language, not by country. Two open countries with different terms need one more choice here.
