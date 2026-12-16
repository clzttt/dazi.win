import { z } from "zod";

/** /pricing's search params: `checkout=success` when Creem sends the buyer
 * back (worker/api/billing/routes.ts sets the url). */
export const PricingSearchSchema = z.object({
  checkout: z.enum(["success"]).optional().catch(undefined),
});
