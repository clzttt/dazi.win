/**
 * A payment provider, as the billing routes use it: Creem (cards: creem.ts)
 * and Waffo (WeChat Pay, Alipay: waffo.ts). Another provider implements the same calls and maps its webhook events to
 * `BillingEvent`s; the routes and the subscriptions table stay as they are.
 */
import type { PlanId } from "./plans";

export type CheckoutRequest = {
  productId: string;
  /** where the provider sends the buyer after paying */
  successUrl: string;
  /** prefilled on the checkout page */
  email?: string;
  /** returned on the webhook events: who bought which plan */
  metadata: { userId: string; plan: PlanId };
};

export type BillingProvider = {
  /** stored in subscriptions.provider and billing_events.provider */
  readonly id: string;
  /** The hosted checkout page's URL. */
  createCheckout(request: CheckoutRequest): Promise<string>;
  /** A link to the customer's billing portal (cancel, invoices, card). */
  createPortalLink(customerId: string): Promise<string>;
  /** Whether the webhook body (exactly as received) carries a valid
   * signature: `headers` are the request's. */
  verifyWebhook(rawBody: string, headers: Headers): Promise<boolean>;
  /** The event in the body (already verified), or undefined if it isn't
   * one. */
  parseWebhook(
    body: unknown,
    planOfProduct: (productId: string | undefined) => PlanId | undefined,
  ): BillingEvent | undefined;
};

/** A webhook event, mapped from the provider's shape. */
export type BillingEvent = {
  /** the provider's event id: an event is handled once */
  id: string;
  type: string;
  /** ms; when the provider created the event (older events don't undo
   * newer ones) */
  createdAt: number;
  change: SubscriptionChange | undefined;
};

/** What an event does to the subscriptions table. */
export type SubscriptionChange =
  | {
      kind: "upsert";
      /** the subscription, or a lifetime purchase's order */
      providerSubId: string;
      /** who bought it (the checkout's metadata): needed to add a row, a
       * known row keeps its user */
      userId: string | undefined;
      plan: PlanId | undefined;
      providerCustomerId: string | undefined;
      status: string;
      /** null: no end (lifetime); undefined: unchanged */
      currentPeriodEnd: Date | null | undefined;
      cancelAtPeriodEnd: boolean;
    }
  | {
      /** one payment, nothing that renews: a row is added once per order */
      kind: "purchase";
      providerSubId: string;
      userId: string | undefined;
      plan: PlanId;
      /** Pro for this long, after any Pro already paid for; undefined: for
       * good (lifetime) */
      days: number | undefined;
    }
  | {
      /** a refund or dispute: Pro taken back */
      kind: "revoke";
      /** subscription ids and lifetime order ids the payment belonged to */
      providerSubIds: string[];
      status: "refunded";
    };
