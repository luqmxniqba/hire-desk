import type { Metadata } from "next";
import { savePromotion, setPrice, setSpend } from "@/features/admin/actions";
import { ChoiceField, ReasonField, StaffDialog, TextField, TickField } from "@/features/admin/forms";
import { currencyNames, intervals, planNames } from "@/features/admin/labels";
import { PageTitle, Section, State, Table } from "@/features/admin/ui";
import { count, day, money } from "@/features/admin/words";
import { currencies } from "@/i18n/config";
import type { Plan } from "@/lib/vocabulary";
import { asStaff } from "@/server/db";
import { isDemo } from "@/server/env";
import { canStaff, requireStaff } from "@/server/staff";

export const metadata: Metadata = { title: "Prices and offers" };

const paid = [["premium", "Premium"], ["elite", "Elite"]] as const;

function OfferFields({ offer }: { offer?: { code: string; percent_off: number; periods: number; plan_slug: string | null; billing_interval: string | null; ends_at: Date | null; max_redemptions: number | null; active: boolean } }) {
  return (
    <>
      {offer ? null : <TextField name="code" label="Code" hint="4 to 20 letters and numbers" limit={20} autoCapitalize="characters" autoComplete="off" />}
      <div className="grid grid-cols-2 gap-6">
        <TextField name="percent" label="Percent off" type="number" inputMode="numeric" min={5} max={90} defaultValue={offer?.percent_off ?? 25} />
        <TextField name="periods" label="Payments it covers" type="number" inputMode="numeric" min={1} max={12} defaultValue={offer?.periods ?? 3} />
      </div>
      <div className="grid grid-cols-2 gap-6">
        <ChoiceField name="plan" label="Membership" empty="Either" options={paid} defaultValue={offer?.plan_slug ?? ""} />
        <ChoiceField name="interval" label="Paid" empty="Either way" options={Object.entries(intervals)} defaultValue={offer?.billing_interval ?? ""} />
      </div>
      <div className="grid grid-cols-2 gap-6">
        <TextField name="ends" label="Last day" type="date" optional defaultValue={offer?.ends_at?.toISOString().slice(0, 10)} />
        <TextField name="most" label="Most uses" type="number" inputMode="numeric" min={1} optional defaultValue={offer?.max_redemptions ?? undefined} />
      </div>
      <TickField name="active" label="Can be used now" defaultChecked={offer?.active ?? true} />
    </>
  );
}

export default async function PricesPage() {
  const viewer = await requireStaff("pricing.manage");
  const { prices, offers, spending } = await asStaff(viewer.userId, async (tx) => ({
    prices: await tx.selectFrom("plan_prices").select(["plan_slug", "billing_interval", "currency", "amount_minor"]).where("active", "=", true).execute(),
    offers: await tx.selectFrom("promotions").selectAll().orderBy("created_at", "desc").execute(),
    spending: canStaff(viewer, "analytics.read") ? await tx.selectFrom("marketing_spend").selectAll().orderBy("month", "desc").orderBy("channel").limit(12).execute() : [],
  }));
  const amountOf = (plan: string, interval: string, currency: string) => prices.find((price) => price.plan_slug === plan && price.billing_interval === interval && price.currency === currency)?.amount_minor;
  return (
    <>
      <PageTitle title="Prices and offers">
        A new price applies to memberships that start after it. Everyone already paying keeps the price they agreed to.
      </PageTitle>
      <Section title="Prices" note="Including VAT. Standard is always free.">
        <Table
          label="Prices"
          columns={[{ label: "Membership" }, ...currencies.map((currency) => ({ label: currencyNames[currency].replace(/^./, (c) => c.toUpperCase()) }))]}
          rows={paid.flatMap(([plan, name]) =>
            (["month", "year"] as const).map((interval) => ({
              key: `${plan}-${interval}`,
              cells: [
                `${name}, ${intervals[interval].toLowerCase()}`,
                ...currencies.map((currency) => {
                  const amount = amountOf(plan, interval, currency);
                  return (
                    <span key={currency} className="flex items-center gap-6">
                      <span className="figures-tabular inline-block min-w-16">{amount === undefined ? "Not sold" : money(amount, currency)}</span>
                      <StaffDialog
                        label="Change"
                        variant="quiet"
                        className="h-8"
                        title={`${name}, ${intervals[interval].toLowerCase()}, in ${currencyNames[currency]}`}
                        description="Shown on the site as soon as you save it. Tell existing members 30 days before moving them to a new price."
                        action={setPrice}
                        values={{ plan, interval, currency }}
                        confirm="Save the price"
                        done="The new price is live."
                      >
                        <TextField name="amount" label="Price" inputMode="decimal" defaultValue={amount === undefined ? "" : (amount / 100).toFixed(2)} />
                        <ReasonField />
                      </StaffDialog>
                    </span>
                  );
                }),
              ],
            })),
          )}
        />
      </Section>
      <Section
        title="Offers"
        note="An introductory price for new members. The full price, and when it starts, is always shown before anyone pays."
        className="mt-16"
        aside={
          <StaffDialog label="New offer" title="New offer" action={savePromotion} confirm="Create it" done="The offer is ready.">
            <OfferFields />
          </StaffDialog>
        }
      >
        <Table
          label="Offers"
          empty="No offers yet."
          columns={[{ label: "Code" }, { label: "What it does" }, { label: "Used", end: true }, { label: "Until" }, { label: "State" }, { label: "Change", end: true, action: true }]}
          rows={offers.map((offer) => {
            const over = Boolean(offer.ends_at && offer.ends_at < new Date()) || Boolean(offer.max_redemptions && offer.redeemed >= offer.max_redemptions);
            return {
              key: offer.id,
              cells: [
                <span key="c" className="font-medium">{offer.code}</span>,
                `${offer.percent_off}% off the first ${offer.periods === 1 ? "payment" : `${offer.periods} payments`} of ${offer.plan_slug ? planNames[offer.plan_slug as Plan] : "any membership"}${offer.billing_interval ? `, ${intervals[offer.billing_interval].toLowerCase()}` : ""}`,
                `${count(offer.redeemed)}${offer.max_redemptions ? ` of ${count(offer.max_redemptions)}` : ""}`,
                offer.ends_at ? day(offer.ends_at) : "No end date",
                <State key="s" tone={offer.active && !over ? "positive" : "neutral"}>{!offer.active ? "Switched off" : over ? "Finished" : "Can be used"}</State>,
                <StaffDialog key="e" label="Edit" variant="quiet" className="h-8" title={`Edit ${offer.code}`} description="Members who have already used it keep what they were promised." action={savePromotion} values={{ code: offer.code }} confirm="Save" done="Saved.">
                  <OfferFields offer={offer} />
                </StaffDialog>,
              ],
            };
          })}
        />
      </Section>
      {canStaff(viewer, "analytics.read") ? (
        <Section
          title="Marketing spending"
          note={isDemo() ? "Sample figures, invented for the demonstration. On a live service somebody enters them each month." : "Entered by hand, and used to work out what each new member costs."}
          className="mt-16"
          aside={
            isDemo() ? undefined : (
              <StaffDialog label="Add spending" title="Add spending" description="Entering the same month and channel again replaces what was there." action={setSpend} confirm="Save" done="Saved.">
                <TextField name="month" label="Month" type="month" />
                <TextField name="channel" label="Channel" hint="Such as search, press or events" limit={40} />
                <TextField name="amount" label="Amount in pounds" inputMode="decimal" />
              </StaffDialog>
            )
          }
        >
          <Table
            label="Marketing spending"
            stack={false}
            empty="Nothing entered yet."
            columns={[{ label: "Month" }, { label: "Channel" }, { label: "Amount", end: true }]}
            rows={spending.map((row) => ({ key: `${row.month}-${row.channel}`, cells: [day(`${row.month}T12:00:00Z`).replace(/^1 /, ""), row.channel.charAt(0).toUpperCase() + row.channel.slice(1), money(Number(row.amount_minor))] }))}
          />
        </Section>
      ) : null}
    </>
  );
}
