import type { BillingInterval } from "@/lib/vocabulary";

/**
 * Every date a membership depends on, worked out in one place and tested on its own.
 *
 * Periods are counted from the day the contract began, so a membership that starts on the 31st
 * renews on the last day of shorter months and returns to the 31st afterwards.
 */
const day = 86_400_000;

function addMonths(from: Date, months: number): Date {
  const result = new Date(from);
  const wanted = from.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(wanted, last));
  return result;
}

/** A full number of days that never ends early: up to the last moment of the final day. */
function endOfDayAfter(from: Date, days: number): Date {
  const end = new Date(from.getTime() + days * day);
  end.setUTCHours(23, 59, 59, 0);
  return end;
}

const reminderLeadDays: Record<BillingInterval, number> = { month: 7, year: 21 };

export const billingClock = {
  /** The end of the nth period counted from the start of the contract. */
  advance: (startedAt: Date, interval: BillingInterval, periods: number): Date =>
    addMonths(startedAt, interval === "year" ? periods * 12 : periods),

  /**
   * The end of the period after this one. Counted from the start of the contract, so the day of
   * the month survives short months and a change between monthly and yearly.
   */
  following(startedAt: Date, periodEnd: Date, interval: BillingInterval): Date {
    const months =
      (periodEnd.getUTCFullYear() - startedAt.getUTCFullYear()) * 12 + periodEnd.getUTCMonth() - startedAt.getUTCMonth();
    return addMonths(startedAt, months + (interval === "year" ? 12 : 1));
  },

  coolingOffEnd: (from: Date, days: number): Date => endOfDayAfter(from, days),

  /**
   * Annual members are reminded before each renewal. Monthly members are reminded at least once
   * in every six months, ahead of the payment that falls at the end of that half-year. Everybody
   * is told before an introductory price gives way to the full one.
   */
  nextReminder({
    interval,
    startedAt,
    periodEnd,
    fullPriceFrom = null,
    after = new Date(),
    leadDays = reminderLeadDays,
  }: {
    interval: BillingInterval;
    startedAt: Date;
    periodEnd: Date;
    fullPriceFrom?: Date | null;
    after?: Date;
    leadDays?: Record<BillingInterval, number>;
  }): Date {
    const lead = leadDays[interval] * day;
    const regular = () => {
      if (interval === "year") {
        const due = new Date(periodEnd.getTime() - lead);
        return due > after ? due : new Date(addMonths(periodEnd, 12).getTime() - lead);
      }
      for (let half = 1; ; half += 1) {
        const due = new Date(addMonths(startedAt, half * 6).getTime() - lead);
        if (due > after) return due;
      }
    };
    const next = regular();
    const ending = fullPriceFrom ? new Date(fullPriceFrom.getTime() - lead) : null;
    return ending && ending > after && ending < next ? ending : next;
  },

  /** Whole days of a period already used, counting the day it began. */
  daysUsed: (start: Date, now: Date): number => Math.max(1, Math.ceil((now.getTime() - start.getTime()) / day)),
  daysIn: (start: Date, end: Date): number => Math.max(1, Math.round((end.getTime() - start.getTime()) / day)),
};
