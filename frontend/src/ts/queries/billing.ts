import { queryOptions } from "@tanstack/solid-query";

import { fetchPlans } from "../billing/api";
import { baseKey } from "./utils/keys";

// oxlint-disable-next-line typescript/explicit-function-return-type
export const getBillingPlansQueryOptions = () =>
  queryOptions({
    queryKey: baseKey("billingPlans"),
    queryFn: fetchPlans,
    staleTime: 5 * 60 * 1000,
  });
