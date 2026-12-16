import { JSXElement, Match, Switch } from "solid-js";

import type { PaymentOutcome } from "../../../billing/membership";

import { Fa } from "../../common/Fa";

/** Back from the checkout: waiting for the payment to turn into Pro. */
export function PaymentStatus(props: {
  status: "pending" | PaymentOutcome;
}): JSXElement {
  return (
    <div
      class="flex items-center gap-3 rounded-lg bg-sub-alt p-4"
      role="status"
      data-payment-status={props.status}
    >
      <Switch>
        <Match when={props.status === "pending"}>
          <Fa icon="fa-circle-notch" spin fixedWidth class="text-sub" />
          <span>正在确认支付状态…</span>
        </Match>
        <Match when={props.status === "confirmed"}>
          <Fa icon="fa-check" fixedWidth class="text-main" />
          <span>欢迎加入打字赢 Pro！会员权益已生效。</span>
        </Match>
        <Match when={props.status === "timeout"}>
          <Fa icon="fa-info-circle" fixedWidth class="text-sub" />
          <span>支付已收到，状态同步可能需要几秒，请稍后刷新查看。</span>
        </Match>
      </Switch>
    </div>
  );
}
