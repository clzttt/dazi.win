import { JSXElement, Show } from "solid-js";

import type { BillingPlan } from "../../../billing/api";

import { planName } from "../../../billing/membership";
import { tr } from "../../../i18n";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";

const UNIT: Record<BillingPlan["interval"], string> = {
  month: tr("/ 月", "/ month"),
  year: tr("/ 年", "/ year"),
  once: tr("一次买断", "one-time"),
};

const NOTE: Record<BillingPlan["interval"], string> = {
  month: tr("按月自动续费，可随时取消", "Renews monthly, cancel anytime"),
  year: tr(
    "按年自动续费，比月付更划算，可随时取消",
    "Renews yearly, better value than monthly, cancel anytime",
  ),
  once: tr(
    "一次付款，永久有效，不会自动续费",
    "Pay once, yours forever, never renews",
  ),
};

const WALLET_YEAR_NOTE = tr(
  "微信 / 支付宝付一次用 365 天，到期不续费",
  "WeChat Pay / Alipay: pay once for 365 days, never renews",
);

/** A plan on sale: its price, and the buttons to buy it (by card; by WeChat
 * Pay or Alipay where the plan is sold that way). */
export function PlanCard(props: {
  plan: BillingPlan;
  buttonText: string;
  disabled: boolean;
  onChoose: () => void;
  walletText: string;
  onChooseWallet: () => void;
}): JSXElement {
  return (
    <div
      class={cn(
        "group relative flex flex-col gap-3 rounded-lg bg-sub-alt p-6 transition-all duration-150 hover:-translate-y-0.5",
        props.plan.recommended
          ? "ring-2 ring-main"
          : "ring-1 ring-sub/35 hover:ring-2 hover:ring-main/80",
      )}
      data-plan={props.plan.id}
    >
      <Show when={props.plan.recommended}>
        <div class="absolute -top-3 left-6 rounded bg-main px-2 py-0.5 text-xs text-bg">
          {tr("推荐", "recommended")}
        </div>
      </Show>
      <div class="text-sub">{planName(props.plan.id)}</div>
      <div class="flex items-baseline gap-2">
        <span class="text-4xl text-text">{props.plan.price}</span>
        <span class="text-sub">{UNIT[props.plan.interval]}</span>
      </div>
      {/* two lines on every card, so that the buttons line up */}
      <div class="flex flex-col gap-1 text-xs text-sub sm:min-h-9">
        <div>{NOTE[props.plan.interval]}</div>
        <Show
          when={props.plan.wallet === true && props.plan.interval === "year"}
        >
          <div>{WALLET_YEAR_NOTE}</div>
        </Show>
      </div>
      <Button
        text={props.buttonText}
        class={cn(
          "mt-2 w-full py-2.5 font-medium transition-colors",
          props.plan.recommended
            ? // always the theme's highlight, hover included
              "[--themable-button-bg:var(--main-color)] [--themable-button-hover-bg:var(--main-color)] [--themable-button-hover-text:var(--bg-color)] [--themable-button-text:var(--bg-color)] hover:opacity-90"
            : // stands out from the card; lights up with it
              "ring-1 ring-sub/45 [--themable-button-bg:var(--bg-color)] [--themable-button-hover-bg:var(--main-color)] [--themable-button-hover-text:var(--bg-color)] [--themable-button-text:var(--text-color)] group-hover:ring-main group-hover:[--themable-button-bg:var(--main-color)] group-hover:[--themable-button-text:var(--bg-color)]",
        )}
        disabled={props.disabled}
        onClick={() => props.onChoose()}
      />
      <Show when={props.plan.wallet === true}>
        <Button
          text={props.walletText}
          class="w-full py-2.5 font-medium ring-1 ring-sub/45 transition-colors [--themable-button-bg:var(--bg-color)] [--themable-button-hover-bg:var(--main-color)] [--themable-button-hover-text:var(--bg-color)] [--themable-button-text:var(--text-color)] hover:ring-main"
          disabled={props.disabled}
          onClick={() => props.onChooseWallet()}
        />
      </Show>
    </div>
  );
}
