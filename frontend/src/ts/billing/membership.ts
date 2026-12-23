/**
 * Pro membership as the pages show it: whether it's on sale, what the user
 * has, and waiting for a payment to turn into Pro. The server decides Pro
 * (its subscriptions, written by the payment webhook): nothing here grants
 * it, the success page included.
 */
import { useQuery } from "@tanstack/solid-query";
import { format } from "date-fns/format";
import { Accessor } from "solid-js";
import { z } from "zod";

import { tr } from "../i18n";
import { getServerConfigurationQueryOptions } from "../queries/server-configuration";
import { isOfflineMode } from "../utils/env";

/** The account's Pro membership, as GET /api/users sends it (this fork's
 * addition to the user: the worker's getMembership). */
const MembershipSchema = z.object({
  /** "free", "monthly", "yearly" or "lifetime" */
  plan: z.string(),
  status: z.string(),
  isPro: z.boolean(),
  /** ms; none: free, or lifetime */
  currentPeriodEnd: z.number().optional(),
  /** canceled: Pro until currentPeriodEnd, no renewal */
  cancelAtPeriodEnd: z.boolean().optional(),
  /** paid once (WeChat Pay, Alipay): never renewed, so nothing canceled */
  oneTime: z.boolean().optional(),
  /** bought before: the Creem billing portal has their orders and invoices */
  hasBillingPortal: z.boolean().optional(),
  /** the user's purchases, latest first */
  history: z
    .array(
      z.object({
        plan: z.string(),
        status: z.string(),
        currentPeriodEnd: z.number().optional(),
        cancelAtPeriodEnd: z.boolean(),
        oneTime: z.boolean().optional(),
        updatedAt: z.number(),
      }),
    )
    // the user data is deeply readonly
    .readonly()
    .optional(),
});
export type Membership = z.infer<typeof MembershipSchema>;
export type Purchase = NonNullable<Membership["history"]>[number];

/** The user data's membership, if it has a valid one. */
export function parseMembership(value: unknown): Membership | undefined {
  const parsed = MembershipSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** Whether Pro is on sale: an online build whose server sells it. A hook:
 * follows the server configuration, which loads after the layout mounts. */
export function useBillingEnabled(): Accessor<boolean> {
  const serverConfig = useQuery(() => ({
    ...getServerConfigurationQueryOptions(),
    enabled: !isOfflineMode(),
  }));
  return () =>
    !isOfflineMode() && serverConfig.data?.users.premium.enabled === true;
}

const PLAN_NAMES: Record<string, string> = {
  monthly: tr("月付", "Monthly"),
  yearly: tr("年付", "Yearly"),
  lifetime: tr("终身", "Lifetime"),
};

export const planName = (plan: string): string => PLAN_NAMES[plan] ?? plan;

/** Whether the user may buy a plan: not while lifetime, or while a
 * subscription renews (one canceled at its period's end may be followed by
 * another). The server checks the same. */
export function canBuyPlan(membership: Membership | undefined): boolean {
  if (membership?.isPro !== true) return true;
  return (
    membership.currentPeriodEnd !== undefined &&
    membership.cancelAtPeriodEnd === true
  );
}

/** The membership in a line, eg. "Pro 年付，有效期至 2027-12-16，到期自动续费". */
export function describeMembership(membership: Membership | undefined): string {
  if (membership?.isPro !== true) return tr("免费版", "Free");
  if (membership.currentPeriodEnd === undefined) {
    return tr("Pro 终身会员，永久有效", "Pro Lifetime, never expires");
  }
  const end = format(membership.currentPeriodEnd, "yyyy-MM-dd");
  const plan = planName(membership.plan);
  if (membership.oneTime === true) {
    return tr(
      `Pro ${plan}，有效期至 ${end}，到期不续费`,
      `Pro ${plan}, valid until ${end}, doesn't renew`,
    );
  }
  return membership.cancelAtPeriodEnd === true
    ? tr(
        `Pro ${plan}，已取消自动续费，${end} 到期`,
        `Pro ${plan}, auto-renewal canceled, expires ${end}`,
      )
    : tr(
        `Pro ${plan}，有效期至 ${end}，到期自动续费`,
        `Pro ${plan}, valid until ${end}, renews automatically`,
      );
}

const day = (ms: number): string => format(ms, "yyyy-MM-dd");

/** A purchase's state in a word, eg. "已取消续费". */
export function purchaseStatus(purchase: Purchase, now = Date.now()): string {
  const end = purchase.currentPeriodEnd;
  if (purchase.status === "refunded") return tr("已退款", "Refunded");
  if (purchase.status === "expired" || (end !== undefined && end < now)) {
    return tr("已到期", "Expired");
  }
  if (
    purchase.oneTime !== true &&
    (purchase.status === "canceled" || purchase.cancelAtPeriodEnd)
  ) {
    return tr("已取消续费", "Renewal canceled");
  }
  if (purchase.status === "active" || purchase.status === "trialing") {
    return tr("生效中", "Active");
  }
  if (purchase.status === "paused") return tr("已暂停", "Paused");
  // unpaid, past_due
  return tr("扣款失败", "Payment failed");
}

/** A purchase in a line, eg. "年付 · 生效中 · 有效期至 2027-12-16 · 更新于
 * 2026-12-16". */
export function describePurchase(purchase: Purchase, now = Date.now()): string {
  const status = purchaseStatus(purchase, now);
  const end = purchase.currentPeriodEnd;
  let period: string | undefined;
  if (purchase.status === "refunded") period = undefined;
  else if (end === undefined) period = tr("永久有效", "Never expires");
  else if (end < now) period = tr(`${day(end)} 到期`, `Expired ${day(end)}`);
  else period = tr(`有效期至 ${day(end)}`, `Valid until ${day(end)}`);
  return [
    planName(purchase.plan),
    status,
    period,
    tr(
      `更新于 ${day(purchase.updatedAt)}`,
      `Updated ${day(purchase.updatedAt)}`,
    ),
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
}

export type PaymentOutcome = "confirmed" | "timeout";

const sleepFor = async (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Back from the checkout: the payment's webhook may reach the server a
 * moment after the buyer reaches the site. Reloads the user data until it
 * says Pro, `attempts` times `intervalMs` apart; "timeout" if it never does
 * (the webhook is late: Pro shows on a later visit).
 */
export async function waitForPro(options: {
  isPro: () => boolean;
  refresh: () => Promise<void>;
  attempts?: number;
  intervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<PaymentOutcome> {
  const { attempts = 5, intervalMs = 2000, sleep = sleepFor } = options;
  if (options.isPro()) return "confirmed";
  for (let attempt = 0; attempt < attempts; attempt++) {
    await sleep(intervalMs);
    try {
      await options.refresh();
    } catch {
      // a failed reload: the next attempt
    }
    if (options.isPro()) return "confirmed";
  }
  return "timeout";
}
