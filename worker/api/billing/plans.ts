/**
 * The Pro plans: what each costs, as the pricing page shows it, and which
 * ones this deployment sells (those with a Creem product set). To change a
 * price, change it here and on the products in Creem and Waffo: the page reads it from
 * GET /api/billing/plans. Also update frontend/content/pricing.md, the
 * page's prerendered copy for search engines (prices and the free/Pro table).
 */
import { type Env, isSet } from "../env";
import { getWalletProducts } from "./waffo";

export const PLAN_IDS = ["monthly", "yearly", "lifetime"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const isPlanId = (value: unknown): value is PlanId =>
  PLAN_IDS.some((id) => id === value);

/** A plan as the pricing page shows it. */
export type PublicPlan = {
  id: PlanId;
  /** the price as shown, eg. "$2.99" */
  price: string;
  /** "once": a lifetime purchase, no renewals */
  interval: "month" | "year" | "once";
  recommended: boolean;
  /** also sold by WeChat Pay and Alipay, as one payment */
  wallet: boolean;
};

const PLANS: Record<PlanId, Omit<PublicPlan, "id" | "wallet">> = {
  monthly: { price: "$2.99", interval: "month", recommended: false },
  yearly: { price: "$24.99", interval: "year", recommended: false },
  lifetime: { price: "$39.99", interval: "once", recommended: true },
};

/** Each sold plan's Creem product id. */
export function getPlanProducts(env: Env): Partial<Record<PlanId, string>> {
  const products: Partial<Record<PlanId, string>> = {};
  const set = (plan: PlanId, value: string | undefined): void => {
    if (isSet(value)) products[plan] = value.trim();
  };
  set("monthly", env.CREEM_PRODUCT_MONTHLY);
  set("yearly", env.CREEM_PRODUCT_YEARLY);
  set("lifetime", env.CREEM_PRODUCT_LIFETIME);
  return products;
}

/** The plan a Creem product is sold as, if it's one of ours. */
export function planOfProduct(
  env: Env,
  productId: string | undefined,
): PlanId | undefined {
  if (productId === undefined) return undefined;
  const products = getPlanProducts(env);
  return PLAN_IDS.find((plan) => products[plan] === productId);
}

/** Whether Pro is on sale: the API key, the webhook secret (without it a
 * payment couldn't grant Pro) and at least one product. */
export function isBillingEnabled(env: Env): boolean {
  return (
    isSet(env.CREEM_API_KEY) &&
    isSet(env.CREEM_WEBHOOK_SECRET) &&
    Object.keys(getPlanProducts(env)).length > 0
  );
}

/** The plans on sale, cheapest first; none while billing is off. */
export function getPublicPlans(env: Env): PublicPlan[] {
  if (!isBillingEnabled(env)) return [];
  const products = getPlanProducts(env);
  const wallet: Partial<Record<PlanId, string>> = getWalletProducts(env);
  return PLAN_IDS.filter((id) => products[id] !== undefined).map((id) => ({
    id,
    ...PLANS[id],
    wallet: wallet[id] !== undefined,
  }));
}
