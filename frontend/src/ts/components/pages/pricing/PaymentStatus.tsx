import { JSXElement, Match, Switch } from "solid-js";

import type { PaymentOutcome } from "../../../billing/membership";

import { tr } from "../../../i18n";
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
          <span>{tr("正在确认支付状态…", "Confirming your payment…")}</span>
        </Match>
        <Match when={props.status === "confirmed"}>
          <Fa icon="fa-check" fixedWidth class="text-main" />
          <span>
            {tr(
              "欢迎加入打字赢 Pro！会员权益已生效。",
              "Welcome to 打字赢 Pro! Your membership is now active.",
            )}
          </span>
        </Match>
        <Match when={props.status === "timeout"}>
          <Fa icon="fa-info-circle" fixedWidth class="text-sub" />
          <span>
            {tr(
              "支付已收到，状态同步可能需要几秒，请稍后刷新查看。",
              "Payment received. It may take a few seconds to sync, please refresh shortly.",
            )}
          </span>
        </Match>
      </Switch>
    </div>
  );
}
