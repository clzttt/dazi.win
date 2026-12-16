import { useQuery } from "@tanstack/solid-query";
import {
  createSignal,
  For,
  JSXElement,
  Match,
  onMount,
  Show,
  Switch,
} from "solid-js";

import type { BillingPlan, PlanId } from "../../../billing/api";

import { isAuthenticated } from "../../../auth/state";
import { goToBillingPortal, goToCheckout } from "../../../billing/actions";
import {
  canBuyPlan,
  type Membership,
  type PaymentOutcome,
  planName,
  waitForPro,
} from "../../../billing/membership";
import { getBillingPlansQueryOptions } from "../../../queries/billing";
import { getUserData, refreshUserData } from "../../../queries/user";
import { navigate } from "../../../router/navigate";
import { useRouteSearch } from "../../../router/search-params";
import { Button } from "../../common/Button";
import { H2 } from "../../common/Headers";
import { LoadingCircle } from "../../common/LoadingCircle";
import { CurrentPlan } from "./CurrentPlan";
import { PaymentStatus } from "./PaymentStatus";
import { PlanCard } from "./PlanCard";
import { PlanComparison } from "./PlanComparison";

/**
 * /pricing: Free and Pro, the plans on sale, a member's plan, and the
 * return from the checkout (?checkout=success). Pro shows once the server
 * says so (the payment's webhook), never because of the url.
 */
export function PricingPage(): JSXElement {
  const { search, replace } = useRouteSearch("/pricing");
  const plansQuery = useQuery(() => getBillingPlansQueryOptions());
  const [payment, setPayment] = createSignal<"pending" | PaymentOutcome>();
  const [busyPlan, setBusyPlan] = createSignal<PlanId>();

  const membership = (): Membership | undefined => getUserData()?.membership;
  const [portalBusy, setPortalBusy] = createSignal(false);

  onMount(() => {
    if (search().checkout !== "success") return;
    // once: a reload or a shared link doesn't wait again
    replace(() => ({}));
    if (!isAuthenticated()) return;
    setPayment("pending");
    void waitForPro({
      isPro: () => getUserData()?.membership?.isPro === true,
      refresh: refreshUserData,
    }).then(setPayment);
  });

  const choose = async (plan: PlanId): Promise<void> => {
    if (!isAuthenticated()) {
      await navigate({ to: "/login" });
      return;
    }
    setBusyPlan(plan);
    await goToCheckout(plan);
    setBusyPlan(undefined);
  };

  const buttonText = (plan: BillingPlan): string => {
    if (busyPlan() === plan.id) return "正在前往支付…";
    if (!isAuthenticated()) return "登录后购买";
    return `选择${planName(plan.id)}`;
  };

  return (
    <div class="mx-auto flex w-full max-w-4xl flex-col gap-8 py-4">
      <header class="flex flex-col gap-2">
        <H2 text="打字赢 Pro" fa={{ icon: "fa-gem" }} class="pb-0 text-text" />
        <p class="text-sub">
          打字测试的全部功能都免费。Pro
          给常练习的你更大的云端成绩空间、更多标签与预设，以及不含广告的页面，也帮助打字赢持续运营。
        </p>
      </header>

      <Show when={payment()}>
        {(status) => <PaymentStatus status={status()} />}
      </Show>

      <Show when={membership()?.isPro === true ? membership() : undefined}>
        {(current) => <CurrentPlan membership={current()} />}
      </Show>

      <Show when={canBuyPlan(membership())}>
        <Switch>
          <Match when={plansQuery.isPending}>
            <div class="grid place-items-center py-8">
              <LoadingCircle />
            </div>
          </Match>
          <Match when={plansQuery.isError}>
            <p class="text-error">无法加载会员方案，请稍后再试。</p>
          </Match>
          <Match when={(plansQuery.data?.plans.length ?? 0) === 0}>
            <p class="text-sub">会员功能暂未开放，敬请期待。</p>
          </Match>
          <Match when={plansQuery.data}>
            {(data) => (
              <div class="grid gap-6 sm:grid-cols-3">
                <For each={data().plans}>
                  {(plan) => (
                    <PlanCard
                      plan={plan}
                      buttonText={buttonText(plan)}
                      disabled={busyPlan() !== undefined}
                      onChoose={() => void choose(plan.id)}
                    />
                  )}
                </For>
              </div>
            )}
          </Match>
        </Switch>
      </Show>

      <Show
        when={
          membership()?.isPro !== true &&
          membership()?.hasBillingPortal === true
        }
      >
        <div>
          <Button
            variant="text"
            text="查看历史订单与账单"
            fa={{ icon: "fa-external-link-alt", fixedWidth: true }}
            disabled={portalBusy()}
            onClick={() => {
              setPortalBusy(true);
              void goToBillingPortal().finally(() => setPortalBusy(false));
            }}
          />
        </div>
      </Show>

      <PlanComparison />

      <footer class="flex flex-col gap-1 text-xs text-sub">
        <p>
          价格以美元计。支付由 Creem 作为经销商（Merchant of
          Record）处理，可能按你所在地区另含税费；打字赢不会接触你的银行卡信息。
        </p>
        <p>
          月付和年付到期自动续费，可随时在「管理订阅与账单」中取消，取消后会员保留到当期结束。退款与其他说明见
          <a class="text-main" href="/terms-of-service#billing">
            服务条款
          </a>
          和
          <a class="text-main" href="/privacy-policy">
            隐私政策
          </a>
          。
        </p>
      </footer>
    </div>
  );
}
