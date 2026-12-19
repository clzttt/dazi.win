import { createSignal, JSXElement, Show } from "solid-js";

import { goToBillingPortal } from "../../../billing/actions";
import {
  describeMembership,
  type Membership,
} from "../../../billing/membership";
import { tr } from "../../../i18n";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

/** A Pro member's plan, and the way to the billing portal. */
export function CurrentPlan(props: { membership: Membership }): JSXElement {
  const [busy, setBusy] = createSignal(false);
  return (
    <div
      class="flex flex-col items-start justify-between gap-4 rounded-lg bg-sub-alt p-6 ring-1 ring-sub/35 sm:flex-row sm:items-center"
      data-current-plan={props.membership.plan}
    >
      <div class="flex flex-col gap-1">
        <div class="flex items-center gap-2 text-sub">
          <Fa icon="fa-gem" class="text-main" />
          {tr("当前方案", "Current plan")}
        </div>
        <div class="text-text">{describeMembership(props.membership)}</div>
      </div>
      <Show when={props.membership.hasBillingPortal === true}>
        <Button
          text={tr("管理订阅与账单", "Manage subscription and billing")}
          fa={{ icon: "fa-external-link-alt", fixedWidth: true }}
          // as the plan cards' buttons: stands out from the card
          class="px-4 py-2.5 font-medium ring-1 ring-sub/45 transition-colors [--themable-button-bg:var(--bg-color)] [--themable-button-hover-bg:var(--main-color)] [--themable-button-hover-text:var(--bg-color)] [--themable-button-text:var(--text-color)] hover:ring-main"
          disabled={busy()}
          onClick={() => {
            setBusy(true);
            void goToBillingPortal().finally(() => setBusy(false));
          }}
        />
      </Show>
    </div>
  );
}
