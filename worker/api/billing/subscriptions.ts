/**
 * Webhook events into the subscriptions table: one row per provider
 * subscription (or lifetime order), unique on (provider, provider_sub_id).
 * getMembership (common.ts) reads Pro from it, nothing else grants it.
 */
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";

import * as schema from "../../db/schema";
import type { Db } from "../auth";
import { getMembership } from "../common";
import type { BillingEvent, SubscriptionChange } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "applied", or why the event changed nothing. */
export type ApplyOutcome =
  | "applied"
  | "no change"
  | "stale"
  | "unknown subscription"
  | "unknown user";

/**
 * Applies the event's change. `updated_at` holds the time of the event that
 * last wrote the row: an older event delivered late (Creem retries for a
 * day) doesn't undo a newer one.
 */
export async function applyBillingEvent(
  db: Db,
  provider: string,
  event: BillingEvent,
): Promise<ApplyOutcome> {
  const change = event.change;
  if (change === undefined) return "no change";
  const eventTime = new Date(event.createdAt);

  if (change.kind === "revoke") {
    const revoked = await db
      .update(schema.subscriptions)
      .set({
        status: change.status,
        cancelAtPeriodEnd: false,
        updatedAt: eventTime,
      })
      .where(
        and(
          eq(schema.subscriptions.provider, provider),
          inArray(schema.subscriptions.providerSubId, change.providerSubIds),
        ),
      )
      .returning({ id: schema.subscriptions.id });
    return revoked.length > 0 ? "applied" : "unknown subscription";
  }

  if (change.kind === "purchase") {
    return addPurchase(db, provider, change, eventTime);
  }

  const existing = await db
    .select()
    .from(schema.subscriptions)
    .where(
      and(
        eq(schema.subscriptions.provider, provider),
        eq(schema.subscriptions.providerSubId, change.providerSubId),
      ),
    )
    .get();

  if (existing !== undefined) {
    if (existing.updatedAt.getTime() > event.createdAt) return "stale";
    // a refund stands against the cancel Creem sends after it (which says
    // the period is paid); only a payment brings the subscription back
    const refunded =
      existing.status === "refunded" &&
      change.status !== "active" &&
      change.status !== "trialing";
    // a known subscription keeps its user, whatever the event says
    await db
      .update(schema.subscriptions)
      .set({
        status: refunded ? existing.status : change.status,
        cancelAtPeriodEnd: refunded ? false : change.cancelAtPeriodEnd,
        updatedAt: eventTime,
        ...(change.plan === undefined ? {} : { plan: change.plan }),
        ...(change.providerCustomerId === undefined
          ? {}
          : { providerCustomerId: change.providerCustomerId }),
        ...(change.currentPeriodEnd === undefined
          ? {}
          : { currentPeriodEnd: change.currentPeriodEnd }),
      })
      .where(eq(schema.subscriptions.id, existing.id));
    return "applied";
  }

  // a new row needs its buyer and plan (from our checkout's metadata)
  if (change.userId === undefined || change.plan === undefined) {
    return "unknown subscription";
  }
  const user = await db
    .select({ id: schema.authUsers.id })
    .from(schema.authUsers)
    .where(eq(schema.authUsers.id, change.userId))
    .get();
  if (user === undefined) return "unknown user";

  await db
    .insert(schema.subscriptions)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      provider,
      providerCustomerId: change.providerCustomerId ?? null,
      providerSubId: change.providerSubId,
      plan: change.plan,
      status: change.status,
      currentPeriodEnd: change.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: change.cancelAtPeriodEnd,
      updatedAt: eventTime,
    })
    // two deliveries racing: the first one's row stands
    .onConflictDoNothing();
  return "applied";
}

/** A purchase that doesn't renew: its row, once per order (a redelivery
 * can't undo a refund). Days start when the Pro already paid for ends, so
 * buying early loses none. */
async function addPurchase(
  db: Db,
  provider: string,
  change: Extract<SubscriptionChange, { kind: "purchase" }>,
  paidAt: Date,
): Promise<ApplyOutcome> {
  if (change.userId === undefined) return "unknown user";
  const user = await db
    .select({ id: schema.authUsers.id })
    .from(schema.authUsers)
    .where(eq(schema.authUsers.id, change.userId))
    .get();
  if (user === undefined) return "unknown user";

  let end: Date | null = null;
  if (change.days !== undefined) {
    const { currentPeriodEnd = 0 } = await getMembership(db, user.id);
    end = new Date(
      Math.max(paidAt.getTime(), currentPeriodEnd) + change.days * DAY_MS,
    );
  }
  const added = await db
    .insert(schema.subscriptions)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      provider,
      providerSubId: change.providerSubId,
      plan: change.plan,
      status: "active",
      currentPeriodEnd: end,
      // nothing renews: another plan may be bought at any time
      cancelAtPeriodEnd: end !== null,
      updatedAt: paidAt,
    })
    .onConflictDoNothing()
    .returning({ id: schema.subscriptions.id });
  return added.length > 0 ? "applied" : "no change";
}

/** The provider's customer id of the user's latest subscription. */
export async function findCustomerId(
  db: Db,
  provider: string,
  userId: string,
): Promise<string | undefined> {
  const row = await db
    .select({ customerId: schema.subscriptions.providerCustomerId })
    .from(schema.subscriptions)
    .where(
      and(
        eq(schema.subscriptions.userId, userId),
        eq(schema.subscriptions.provider, provider),
        isNotNull(schema.subscriptions.providerCustomerId),
      ),
    )
    .orderBy(desc(schema.subscriptions.updatedAt))
    .get();
  return row?.customerId ?? undefined;
}
