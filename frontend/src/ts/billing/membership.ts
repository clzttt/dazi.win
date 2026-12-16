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
});
export type Membership = z.infer<typeof MembershipSchema>;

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
  monthly: "月付",
  yearly: "年付",
  lifetime: "终身",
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
  if (membership?.isPro !== true) return "免费版";
  if (membership.currentPeriodEnd === undefined) {
    return "Pro 终身会员，永久有效";
  }
  const end = format(membership.currentPeriodEnd, "yyyy-MM-dd");
  const plan = planName(membership.plan);
  return membership.cancelAtPeriodEnd === true
    ? `Pro ${plan}，已取消自动续费，${end} 到期`
    : `Pro ${plan}，有效期至 ${end}，到期自动续费`;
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
