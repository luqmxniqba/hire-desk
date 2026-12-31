import "server-only";
import type { Currency } from "@/i18n/config";
import { env } from "@/server/env";

/**
 * Taking money belongs to a payment provider that has approved the business in writing. Until one
 * has, this file is all there is to paying: nobody is asked for a card and nobody is charged.
 *
 * To connect one: implement PaymentProvider, add it to `providers`, collect the card on the
 * provider's own page before subscribe() is called, and check webhook signatures before acting on
 * them. See docs/DEPLOYMENT.md, "Payments".
 */
export interface PaymentProvider {
  readonly name: string;
  /** True when nothing real happens. Every page that shows a payment says so. */
  readonly simulated: boolean;
  /** Takes a payment with the method the member saved. The same key must never charge twice. */
  charge(input: { key: string; userId: string; amountMinor: number; currency: Currency; description: string }): Promise<{
    paid: boolean;
    reference: string;
  }>;
  /** Returns money to the way it was paid. */
  refund(input: { key: string; paymentReference: string; amountMinor: number; currency: Currency }): Promise<void>;
}

const simulated: PaymentProvider = {
  name: "simulated",
  simulated: true,
  charge: async ({ key }) => ({ paid: true, reference: `simulated_${key}` }),
  refund: async () => undefined,
};

const providers: Record<string, PaymentProvider> = { simulated };
export const paymentProvider = (): PaymentProvider | null => providers[env().billingProvider] ?? null;
