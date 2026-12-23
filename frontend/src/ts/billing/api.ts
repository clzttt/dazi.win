/**
 * The worker's Pro membership endpoints (worker/api/billing/routes.ts,
 * this fork's own: not in @monkeytype/contracts). Pro itself comes from the
 * user data (`membership`), which the payment webhook updates.
 */
import { z } from "zod";
import { envConfig } from "virtual:env-config";

import { tr } from "../i18n";

const PlanSchema = z.object({
  id: z.enum(["monthly", "yearly", "lifetime"]),
  /** as shown, eg. "$2.99" */
  price: z.string(),
  /** "once": a lifetime purchase */
  interval: z.enum(["month", "year", "once"]),
  recommended: z.boolean(),
  /** also sold by WeChat Pay and Alipay, as one payment */
  wallet: z.boolean().optional(),
});
export type BillingPlan = z.infer<typeof PlanSchema>;
export type PlanId = BillingPlan["id"];

const PlansSchema = z.object({
  enabled: z.boolean(),
  plans: z.array(PlanSchema),
});
export type BillingPlans = z.infer<typeof PlansSchema>;

const MessageSchema = z.object({ message: z.string() });

/** The answer's body, or an Error with the server's message. */
async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${envConfig.backendUrl}/billing${path}`, {
    credentials: "include",
    ...init,
  });
  const body: unknown = await response.json().catch(() => undefined);
  const answer = schema.safeParse(body);
  if (!response.ok || !answer.success) {
    const message = MessageSchema.safeParse(body);
    throw new Error(
      message.success
        ? message.data.message
        : tr(
            `服务器错误（${response.status}）`,
            `Server error (${response.status})`,
          ),
    );
  }
  return answer.data;
}

const post = (body?: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body ?? {}),
});

/** The plans on sale and their prices. */
export async function fetchPlans(): Promise<BillingPlans> {
  return request("/plans", PlansSchema);
}

/** "card": Creem; "wallet": WeChat Pay or Alipay, by Waffo */
export type PayBy = "card" | "wallet";

/** A checkout for the plan: the payment page to go to. */
export async function createCheckout(
  plan: PlanId,
  payBy: PayBy = "card",
): Promise<string> {
  const answer = await request(
    "/checkout",
    z.object({ checkoutUrl: z.string().url() }),
    post(payBy === "wallet" ? { plan, pay: "wallet" } : { plan }),
  );
  return answer.checkoutUrl;
}

/** The billing portal (cancel, invoices, payment method) to go to. */
export async function createPortalLink(): Promise<string> {
  const answer = await request(
    "/portal",
    z.object({ portalUrl: z.string().url() }),
    post(),
  );
  return answer.portalUrl;
}
