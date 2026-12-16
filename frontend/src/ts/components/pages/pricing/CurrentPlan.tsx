import { createSignal, JSXElement } from "solid-js";

import { goToBillingPortal } from "../../../billing/actions";
import {
  describeMembership,
  type Membership,
} from "../../../billing/membership";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

/** A Pro member's plan, and the way to the billing portal. */
export function CurrentPlan(props: { membership: Membership }): JSXElement {
  const [busy, setBusy] = createSignal(false);
  return (
    <div
      class="flex flex-col items-start justify-between gap-4 rounded-lg bg-sub-alt p-6 sm:flex-row sm:items-center"
      data-current-plan={props.membership.plan}
    >
      <div class="flex flex-col gap-1">
        <div class="flex items-center gap-2 text-sub">
          <Fa icon="fa-gem" class="text-main" />
          当前方案
        </div>
        <div class="text-text">{describeMembership(props.membership)}</div>
      </div>
      <Button
        text="管理订阅与账单"
        fa={{ icon: "fa-external-link-alt", fixedWidth: true }}
        disabled={busy()}
        onClick={() => {
          setBusy(true);
          void goToBillingPortal().finally(() => setBusy(false));
        }}
      />
    </div>
  );
}
