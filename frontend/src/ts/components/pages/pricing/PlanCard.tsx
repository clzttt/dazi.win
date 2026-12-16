import { JSXElement, Show } from "solid-js";

import type { BillingPlan } from "../../../billing/api";

import { planName } from "../../../billing/membership";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";

const UNIT: Record<BillingPlan["interval"], string> = {
  month: "/ 月",
  year: "/ 年",
  once: "一次买断",
};

const NOTE: Record<BillingPlan["interval"], string> = {
  month: "按月自动续费，可随时取消",
  year: "按年自动续费，比月付更划算，可随时取消",
  once: "一次付款，永久有效，不会自动续费",
};

/** A plan on sale: its price, and the button to buy it. */
export function PlanCard(props: {
  plan: BillingPlan;
  buttonText: string;
  disabled: boolean;
  onChoose: () => void;
}): JSXElement {
  return (
    <div
      class={cn("relative flex flex-col gap-3 rounded-lg bg-sub-alt p-6", {
        "ring-2 ring-main": props.plan.recommended,
      })}
      data-plan={props.plan.id}
    >
      <Show when={props.plan.recommended}>
        <div class="absolute -top-3 left-6 rounded bg-main px-2 py-0.5 text-xs text-bg">
          推荐
        </div>
      </Show>
      <div class="text-sub">{planName(props.plan.id)}</div>
      <div class="flex items-baseline gap-2">
        <span class="text-4xl text-text">{props.plan.price}</span>
        <span class="text-sub">{UNIT[props.plan.interval]}</span>
      </div>
      <div class="flex-1 text-xs text-sub">{NOTE[props.plan.interval]}</div>
      <Button
        text={props.buttonText}
        class={cn("w-full", {
          "[--themable-button-bg:var(--main-color)] [--themable-button-text:var(--bg-color)]":
            props.plan.recommended,
        })}
        disabled={props.disabled}
        onClick={() => props.onChoose()}
      />
    </div>
  );
}
