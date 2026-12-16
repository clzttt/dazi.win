/**
 * Pro membership, on /api/billing:
 *
 * - GET  /plans: the plans on sale and their prices (public)
 * - POST /checkout: a Creem checkout for a plan (signed in, same origin)
 * - POST /portal: the customer's Creem billing portal (signed in, same origin)
 * - POST /webhook/creem: Creem's events (signed by Creem: no origin check,
 *   see origin.ts). Each event id is handled once.
 *
 * The success page (/pricing?checkout=success) grants nothing: Pro comes
 * from the webhook only, which writes the subscriptions table.
 */
import { eq } from "drizzle-orm";
import { Hono } from "hono";

import * as schema from "../../db/schema";
import { createDb } from "../auth";
import {
  type AppContext,
  type AppEnv,
  ApiError,
  byteLength,
  getMembership,
  readJson,
  requireProfile,
} from "../common";
import { getSiteUrl, isSet } from "../env";
import { createCreem } from "./creem";
import {
  getPlanProducts,
  getPublicPlans,
  isBillingEnabled,
  isPlanId,
  planOfProduct,
} from "./plans";
import { applyBillingEvent, findCustomerId } from "./subscriptions";

const NOT_ON_SALE = "会员功能尚未开放";

/** A webhook body's limit: Creem's events are a few kB. */
const MAX_WEBHOOK_BYTES = 256 * 1024;

async function readRawBody(c: AppContext): Promise<string> {
  const declared = Number(c.req.header("Content-Length") ?? 0);
  if (declared > MAX_WEBHOOK_BYTES) throw new ApiError(413, "请求内容过大");
  const text = await c.req.text();
  if (byteLength(text) > MAX_WEBHOOK_BYTES) {
    throw new ApiError(413, "请求内容过大");
  }
  return text;
}

export const billingRoutes = new Hono<AppEnv>()
  .get("/plans", (c) =>
    c.json({ enabled: isBillingEnabled(c.env), plans: getPublicPlans(c.env) }),
  )
  .post("/checkout", async (c) => {
    if (!isBillingEnabled(c.env)) throw new ApiError(503, NOT_ON_SALE);
    const { user, db } = await requireProfile(c);
    const body = await readJson(c);
    const plan = body["plan"];
    const productId = isPlanId(plan) ? getPlanProducts(c.env)[plan] : undefined;
    if (!isPlanId(plan) || productId === undefined) {
      throw new ApiError(422, "没有这个会员方案");
    }
    // lifetime, or a subscription that renews: nothing more to buy. One
    // canceled at its period's end may be followed by another plan
    const membership = await getMembership(db, user.id);
    if (
      membership.isPro &&
      (membership.currentPeriodEnd === undefined ||
        membership.cancelAtPeriodEnd !== true)
    ) {
      throw new ApiError(409, "你已经是 Pro 会员了");
    }
    const checkoutUrl = await createCreem(c.env).createCheckout({
      productId,
      successUrl: `${getSiteUrl(c.env)}/pricing?checkout=success`,
      email: isSet(user.email ?? undefined) ? (user.email ?? "") : undefined,
      metadata: { userId: user.id, plan },
    });
    return c.json({ checkoutUrl });
  })
  .post("/portal", async (c) => {
    if (!isSet(c.env.CREEM_API_KEY)) throw new ApiError(503, NOT_ON_SALE);
    const { user, db } = await requireProfile(c);
    const creem = createCreem(c.env);
    // the session's own customer only
    const customerId = await findCustomerId(db, creem.id, user.id);
    if (customerId === undefined) throw new ApiError(404, "还没有账单记录");
    const portalUrl = await creem.createPortalLink(customerId);
    return c.json({ portalUrl });
  })
  .post("/webhook/creem", async (c) => {
    if (!isSet(c.env.CREEM_WEBHOOK_SECRET)) {
      throw new ApiError(503, "Webhook 尚未配置");
    }
    // the signature covers these exact bytes: read them before any parsing
    const rawBody = await readRawBody(c);
    const creem = createCreem(c.env);
    if (!(await creem.verifyWebhook(rawBody, c.req.raw.headers))) {
      throw new ApiError(401, "签名无效");
    }
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      throw new ApiError(400, "请求格式错误");
    }
    const event = creem.parseWebhook(body, (productId) =>
      planOfProduct(c.env, productId),
    );
    if (event === undefined) throw new ApiError(400, "请求格式错误");

    const db = createDb(c.env);
    const recorded = await db
      .insert(schema.billingEvents)
      .values({
        eventId: event.id,
        provider: creem.id,
        eventType: event.type,
        payloadJson: rawBody,
      })
      .onConflictDoNothing()
      .returning({ eventId: schema.billingEvents.eventId });
    if (recorded.length === 0) {
      return c.json({ received: true, duplicate: true });
    }

    try {
      const outcome = await applyBillingEvent(db, creem.id, event);
      if (outcome !== "applied" && outcome !== "no change") {
        // answered 200 all the same: a retry wouldn't change it
        console.warn(`[billing] ${event.type} ${event.id}: ${outcome}`);
      }
    } catch (error) {
      // not handled after all: the retry Creem sends gets another go
      await db
        .delete(schema.billingEvents)
        .where(eq(schema.billingEvents.eventId, event.id));
      throw error;
    }
    return c.json({ received: true });
  });
