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

import type { BillingPlan, PayBy, PlanId } from "../../../billing/api";

import { isAuthenticated } from "../../../auth/state";
import { goToBillingPortal, goToCheckout } from "../../../billing/actions";
import {
  canBuyPlan,
  type Membership,
  type PaymentOutcome,
  planName,
  waitForPro,
} from "../../../billing/membership";
import { tr } from "../../../i18n";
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

const REDIRECTING = tr("正在前往支付…", "Redirecting to checkout…");

/**
 * /pricing: Free and Pro, the plans on sale, a member's plan, and the
 * return from the checkout (?checkout=success). Pro shows once the server
 * says so (the payment's webhook), never because of the url.
 */
export function PricingPage(): JSXElement {
  const { search, replace } = useRouteSearch("/pricing");
  const plansQuery = useQuery(() => getBillingPlansQueryOptions());
  const [payment, setPayment] = createSignal<"pending" | PaymentOutcome>();
  const [busyPlan, setBusyPlan] = createSignal<{
    plan: PlanId;
    payBy: PayBy;
  }>();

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

  const choose = async (plan: PlanId, payBy: PayBy): Promise<void> => {
    if (!isAuthenticated()) {
      await navigate({ to: "/login" });
      return;
    }
    setBusyPlan({ plan, payBy });
    await goToCheckout(plan, payBy);
    setBusyPlan(undefined);
  };

  const isBusy = (plan: BillingPlan, payBy: PayBy): boolean =>
    busyPlan()?.plan === plan.id && busyPlan()?.payBy === payBy;

  const buttonText = (plan: BillingPlan): string => {
    if (isBusy(plan, "card")) return REDIRECTING;
    if (!isAuthenticated()) return tr("登录后购买", "Sign in to buy");
    return tr(`选择${planName(plan.id)}`, `Choose ${planName(plan.id)}`);
  };

  const walletText = (plan: BillingPlan): string => {
    if (isBusy(plan, "wallet")) return REDIRECTING;
    return plan.interval === "once"
      ? tr("或用微信 / 支付宝付款", "or WeChat Pay / Alipay")
      : tr(
          "或用微信 / 支付宝付一年，不续费",
          "or WeChat Pay / Alipay, no renewal",
        );
  };

  const hasWallet = (): boolean =>
    plansQuery.data?.plans.some((plan) => plan.wallet === true) === true;

  return (
    <div class="mx-auto flex w-full max-w-4xl flex-col gap-8 py-4">
      <header class="flex flex-col gap-2">
        <H2 text="打字赢 Pro" fa={{ icon: "fa-gem" }} class="pb-0 text-text" />
        <p class="text-sub">
          {tr(
            "打字测试的全部功能都免费。Pro 给常练习的你更大的云端成绩空间、更多标签与预设，以及不含广告的页面，也帮助打字赢持续运营。",
            "Every feature of the typing test is free. Pro gives regular typists more room for cloud results, more tags and presets, and pages without ads, and helps keep 打字赢 running.",
          )}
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
            <p class="text-error">
              {tr(
                "无法加载会员方案，请稍后再试。",
                "Couldn't load the plans, please try again later.",
              )}
            </p>
          </Match>
          <Match when={(plansQuery.data?.plans.length ?? 0) === 0}>
            <p class="text-sub">
              {tr(
                "会员功能暂未开放，敬请期待。",
                "Pro isn't available yet, stay tuned.",
              )}
            </p>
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
                      onChoose={() => void choose(plan.id, "card")}
                      hasWalletRow={hasWallet()}
                      walletText={walletText(plan)}
                      onChooseWallet={() => void choose(plan.id, "wallet")}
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
            text={tr("查看历史订单与账单", "View past orders and invoices")}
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
          {hasWallet()
            ? tr(
                "价格以美元计。银行卡支付由 Creem、微信和支付宝支付由 Waffo 作为经销商（Merchant of Record）处理，可能按你所在地区另含税费；微信和支付宝按结账页显示的人民币金额付款。打字赢不会接触你的付款信息。",
                "Prices are in USD. Card payments are handled by Creem, WeChat Pay and Alipay by Waffo, each as the Merchant of Record, and may include taxes for your region; WeChat Pay and Alipay charge the CNY amount shown at checkout. 打字赢 never sees your payment details.",
              )
            : tr(
                "价格以美元计。支付由 Creem 作为经销商（Merchant of Record）处理，可能按你所在地区另含税费；打字赢不会接触你的银行卡信息。",
                "Prices are in USD. Payments are handled by Creem as the Merchant of Record and may include taxes for your region; 打字赢 never sees your card details.",
              )}
        </p>
        <p>
          {tr(
            "银行卡购买的月付和年付到期自动续费，可随时在「管理订阅与账单」中取消，取消后会员保留到当期结束。退款与其他说明见",
            "Monthly and yearly plans bought by card renew automatically. Cancel anytime under “Manage subscription and billing”; Pro stays active until the end of the current period. For refunds and more, see the ",
          )}
          <a class="text-main" href="/terms-of-service#billing">
            {tr("服务条款", "terms of service")}
          </a>
          {tr("和", " and ")}
          <a class="text-main" href="/privacy-policy">
            {tr("隐私政策", "privacy policy")}
          </a>
          {tr("。", ".")}
        </p>
      </footer>
    </div>
  );
}
