/**
 * Creem (creem.io), the merchant of record selling Pro: hosted checkouts,
 * the customer billing portal, and its webhook events (docs.creem.io).
 *
 * Requests send the API key in `x-api-key`; a `creem_test_` key goes to the
 * test mode API. A webhook's `creem-signature` header is the hex HMAC-SHA256
 * of the raw body, keyed with the webhook secret.
 */
import { ApiError } from "../common";
import { type Env, isSet } from "../env";
import { isPlanId, type PlanId } from "./plans";
import type {
  BillingEvent,
  BillingProvider,
  SubscriptionChange,
} from "./types";

const LIVE_API = "https://api.creem.io/v1";
const TEST_API = "https://test-api.creem.io/v1";

const UNAVAILABLE = "支付服务暂时不可用，请稍后再试";

export const creemApiBase = (apiKey: string): string =>
  apiKey.trim().startsWith("creem_test_") ? TEST_API : LIVE_API;

export function createCreem(env: Env): BillingProvider {
  const apiKey = (env.CREEM_API_KEY ?? "").trim();

  async function post(
    path: string,
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await fetch(`${creemApiBase(apiKey)}${path}`, {
        method: "POST",
        headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (error) {
      console.error(`[creem] POST ${path} failed`, error);
      throw new ApiError(502, UNAVAILABLE);
    }
    const text = await response.text();
    if (!response.ok) {
      console.error(
        `[creem] POST ${path}: ${response.status} ${text.slice(0, 500)}`,
      );
      throw new ApiError(502, UNAVAILABLE);
    }
    const data = parseObject(text);
    if (data === undefined) {
      console.error(`[creem] POST ${path}: not JSON`);
      throw new ApiError(502, UNAVAILABLE);
    }
    return data;
  }

  /** A link Creem returned: https only, so it can't be anything else. */
  function link(data: Record<string, unknown>, key: string): string {
    const url = str(data[key]);
    if (url === undefined || !url.startsWith("https://")) {
      console.error(`[creem] response without ${key}`);
      throw new ApiError(502, UNAVAILABLE);
    }
    return url;
  }

  return {
    id: "creem",

    async createCheckout(request) {
      const data = await post("/checkouts", {
        product_id: request.productId,
        success_url: request.successUrl,
        ...(request.email === undefined
          ? {}
          : { customer: { email: request.email } }),
        metadata: request.metadata,
      });
      return link(data, "checkout_url");
    },

    async createPortalLink(customerId) {
      const data = await post("/customers/billing", {
        customer_id: customerId,
      });
      return link(data, "customer_portal_link");
    },

    async verifyWebhook(rawBody, headers) {
      return verifyCreemSignature(
        env.CREEM_WEBHOOK_SECRET,
        rawBody,
        headers.get("creem-signature"),
      );
    },

    parseWebhook: parseCreemEvent,
  };
}

// ---- signatures

async function hmacSha256(secret: string, body: string): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(body)),
  );
}

/** The `creem-signature` Creem sends with `body` (tests, local scripts). */
export async function creemSignature(
  secret: string,
  body: string,
): Promise<string> {
  return [...(await hmacSha256(secret, body))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Compares every byte, whatever differs, so the time taken doesn't tell
 * how much of a forged signature was right. */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return difference === 0;
}

function hexToBytes(hex: string): Uint8Array | undefined {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return undefined;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** Whether `signature` is the body's HMAC: `rawBody` exactly as received
 * (never re-serialized JSON, whose spacing and key order may differ). */
export async function verifyCreemSignature(
  secret: string | undefined,
  rawBody: string,
  signature: string | null,
): Promise<boolean> {
  if (!isSet(secret) || signature === null) return false;
  const given = hexToBytes(signature.trim());
  if (given === undefined) return false;
  return timingSafeEqual(given, await hmacSha256(secret, rawBody));
}

// ---- webhook events

type Json = Record<string, unknown>;

function parseObject(text: string): Json | undefined {
  try {
    return obj(JSON.parse(text));
  } catch {
    return undefined;
  }
}

const obj = (value: unknown): Json | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Json)
    : undefined;

const str = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/** An expanded object's id, or the id itself (Creem sends either). */
const idOf = (value: unknown): string | undefined =>
  str(value) ?? str(obj(value)?.["id"]);

function dateOf(value: unknown): Date | undefined {
  const text = str(value);
  if (text === undefined) return undefined;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** The status the event itself means, whatever the object says (an
 * expired subscription's status may still read as before). Canceled isn't
 * refunded: Pro stays until the period's end (getMembership). */
const STATUS_OF_EVENT: Record<string, string> = {
  "subscription.canceled": "canceled",
  "subscription.expired": "expired",
  "subscription.unpaid": "unpaid",
  "subscription.paused": "paused",
};

/** Events whose object holds the subscription's current state. */
const SYNC_EVENTS: Record<string, string> = {
  "subscription.active": "active",
  "subscription.paid": "active",
  "subscription.trialing": "trialing",
  "subscription.update": "active",
  "subscription.past_due": "past_due",
  "subscription.scheduled_cancel": "active",
};

type PlanOfProduct = (productId: string | undefined) => PlanId | undefined;

/** The plan: by the product (one of ours), else as the checkout said. */
function planOf(
  productId: string | undefined,
  metadata: Json,
  planOfProduct: PlanOfProduct,
): PlanId | undefined {
  const plan = metadata["plan"];
  return planOfProduct(productId) ?? (isPlanId(plan) ? plan : undefined);
}

function subscriptionChange(
  type: string,
  subscription: Json,
  context: {
    userId?: string;
    plan?: PlanId;
    customerId?: string;
  },
  planOfProduct: PlanOfProduct,
): SubscriptionChange | undefined {
  const providerSubId = str(subscription["id"]);
  if (providerSubId === undefined) return undefined;
  const metadata = obj(subscription["metadata"]) ?? {};
  const given = str(subscription["status"]);

  let status: string;
  let cancelAtPeriodEnd = false;
  const fixed = STATUS_OF_EVENT[type];
  if (fixed !== undefined) {
    status = fixed;
  } else if (
    type === "subscription.scheduled_cancel" ||
    given === "scheduled_cancel"
  ) {
    // canceled, but paid until the period ends
    status = "active";
    cancelAtPeriodEnd = true;
  } else {
    status = given ?? SYNC_EVENTS[type] ?? "active";
    cancelAtPeriodEnd =
      (status === "active" || status === "trialing") &&
      str(subscription["canceled_at"]) !== undefined;
  }
  // canceled: paid until current_period_end_date, never renews
  if (status === "canceled") cancelAtPeriodEnd = true;

  return {
    kind: "upsert",
    providerSubId,
    userId: context.userId ?? str(metadata["userId"]),
    plan:
      context.plan ??
      planOf(idOf(subscription["product"]), metadata, planOfProduct),
    providerCustomerId: context.customerId ?? idOf(subscription["customer"]),
    status,
    currentPeriodEnd: dateOf(subscription["current_period_end_date"]),
    cancelAtPeriodEnd,
  };
}

function checkoutChange(
  checkout: Json,
  planOfProduct: PlanOfProduct,
): SubscriptionChange | undefined {
  const metadata = obj(checkout["metadata"]) ?? {};
  const order = obj(checkout["order"]);
  const subscription = obj(checkout["subscription"]);
  const plan = planOf(
    idOf(checkout["product"]) ?? idOf(order?.["product"]),
    metadata,
    planOfProduct,
  );
  const userId = str(metadata["userId"]);
  const customerId = idOf(checkout["customer"]) ?? idOf(order?.["customer"]);

  if (plan === "lifetime") {
    // one payment: the order is the purchase, Pro never ends
    const providerSubId = idOf(order) ?? str(checkout["id"]);
    if (providerSubId === undefined) return undefined;
    return {
      kind: "upsert",
      providerSubId,
      userId,
      plan,
      providerCustomerId: customerId,
      status: "active",
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    };
  }
  // a subscription without its subscription (or not one of our products):
  // nothing to grant from here, its subscription events carry it
  if (subscription === undefined || plan === undefined) return undefined;
  return subscriptionChange(
    "checkout.completed",
    { status: "active", ...subscription },
    { userId, plan, customerId },
    planOfProduct,
  );
}

/** A refund or dispute: the subscription or lifetime order it was for. */
function revokeChange(payment: Json): SubscriptionChange | undefined {
  const transaction = obj(payment["transaction"]);
  const ids = [
    idOf(payment["subscription"]),
    idOf(transaction?.["subscription"]),
    idOf(payment["order"]),
    idOf(transaction?.["order"]),
    idOf(payment["checkout"]),
  ].filter((id): id is string => id !== undefined);
  if (ids.length === 0) return undefined;
  return {
    kind: "revoke",
    providerSubIds: [...new Set(ids)],
    status: "refunded",
  };
}

/** A verified webhook body as a `BillingEvent`; undefined if it isn't an
 * event. Events that change no membership have no `change`. */
export function parseCreemEvent(
  body: unknown,
  planOfProduct: PlanOfProduct,
): BillingEvent | undefined {
  const event = obj(body);
  const id = str(event?.["id"]);
  const type = str(event?.["eventType"]);
  if (event === undefined || id === undefined || type === undefined) {
    return undefined;
  }
  const createdAt = event["created_at"];
  const object = obj(event["object"]) ?? {};

  let change: SubscriptionChange | undefined;
  if (type === "checkout.completed") {
    change = checkoutChange(object, planOfProduct);
  } else if (
    STATUS_OF_EVENT[type] !== undefined ||
    SYNC_EVENTS[type] !== undefined
  ) {
    change = subscriptionChange(type, object, {}, planOfProduct);
  } else if (type === "refund.created" || type === "dispute.created") {
    change = revokeChange(object);
  }

  return {
    id,
    type,
    createdAt:
      typeof createdAt === "number" && Number.isFinite(createdAt)
        ? createdAt
        : Date.now(),
    change,
  };
}
