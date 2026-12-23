import { createSignal, For, Show } from "solid-js";
import { envConfig } from "virtual:env-config";

import { getAuthUser, isUserVerified } from "../../../auth/state";
import { goToBillingPortal } from "../../../billing/actions";
import {
  describeMembership,
  describePurchase,
  useBillingEnabled,
} from "../../../billing/membership";
import { tr } from "../../../i18n";
import { getUserData } from "../../../queries/user";
import { navigate } from "../../../router/navigate";
import { hideLoaderBar, showLoaderBar } from "../../../states/loader-bar";
import { showErrorNotification } from "../../../states/notifications";
import { Section } from "./utils";

export function AccountTab() {
  const billingEnabled = useBillingEnabled();
  return (
    <>
      <AccountInfo />
      <Show
        when={
          billingEnabled() ||
          getUserData()?.membership?.isPro === true ||
          getUserData()?.membership?.hasBillingPortal === true
        }
      >
        <MembershipAndBilling />
      </Show>
      <ExportData />
    </>
  );
}

/** Whether the account has an email: not one signed in with WeChat only. */
export function hasEmail(): boolean {
  return (getAuthUser()?.email ?? "") !== "";
}

function AccountInfo() {
  return (
    <Section
      title={tr("账号信息", "account info")}
      fa={{ icon: "fa-id-card" }}
      description=<div class="flex flex-col gap-1">
        <div>
          {tr("用户名：", "username: ")}
          <span class="text-text">{getUserData()?.name}</span>
        </div>
        <Show
          when={hasEmail()}
          fallback=<div>
            {tr(
              "你目前仅通过第三方账号（如微信）登录，账号未绑定邮箱，因此无需验证邮箱，也不能用邮箱找回密码。",
              "You only sign in with a third party account (eg. WeChat). No email is linked, so there's nothing to verify and no password to reset by email.",
            )}
          </div>
        >
          <div>
            {tr("邮箱：", "email: ")}
            <span class="text-text">{getAuthUser()?.email}</span>
            {isUserVerified()
              ? tr("（已验证）", " (verified)")
              : tr("（未验证）", " (not verified)")}
          </div>
        </Show>
      </div>
    />
  );
}

function MembershipAndBilling() {
  const [isBusy, setBusy] = createSignal(false);
  const membership = () => getUserData()?.membership;
  const isPro = (): boolean => membership()?.isPro === true;
  const hasPortal = (): boolean => membership()?.hasBillingPortal === true;

  const hint = (): string => {
    // WeChat Pay and Alipay have no portal: one payment, a receipt by email
    if (!hasPortal() && (membership()?.history ?? []).length > 0) {
      return tr(
        "微信和支付宝购买的收据由 Waffo 发送到你付款时填写的邮箱。",
        "Receipts for WeChat Pay and Alipay purchases are emailed by Waffo to the address given at checkout.",
      );
    }
    if (!hasPortal()) {
      return tr(
        "了解 Pro 会员的权益和价格。",
        "See what Pro membership includes and what it costs.",
      );
    }
    return isPro()
      ? tr(
          "在 Creem 账单门户中取消续费、查看发票或更换付款方式。",
          "Cancel renewal, view invoices or change your payment method in the Creem billing portal.",
        )
      : tr(
          "在 Creem 账单门户中查看过往订单、付款记录和发票。",
          "View past orders, payments and invoices in the Creem billing portal.",
        );
  };

  return (
    <Section
      title={tr("会员与账单", "membership and billing")}
      fa={{ icon: "fa-gem" }}
      description=<>
        {tr("当前：", "current: ")}
        <span class="text-text">{describeMembership(membership())}</span>
        <br />
        {hint()}
        <Show when={(membership()?.history ?? []).length > 0}>
          <ul class="mt-2 flex flex-col gap-1 text-xs" data-purchases>
            <For each={membership()?.history}>
              {(purchase) => <li>{describePurchase(purchase)}</li>}
            </For>
          </ul>
        </Show>
      </>
      buttons={[
        ...(hasPortal()
          ? [
              {
                text: isPro()
                  ? tr("管理订阅与账单", "manage subscription and billing")
                  : tr("查看订单与账单", "view orders and billing"),
                disabled: isBusy(),
                onClick: () => {
                  setBusy(true);
                  void goToBillingPortal().finally(() => setBusy(false));
                },
              },
            ]
          : []),
        ...(isPro()
          ? []
          : [
              {
                text: tr("了解 Pro", "learn about Pro"),
                onClick: () => void navigate({ to: "/pricing" }),
              },
            ]),
      ]}
    />
  );
}

function ExportData() {
  const [isExporting, setExporting] = createSignal(false);

  const download = async (): Promise<void> => {
    setExporting(true);
    showLoaderBar();
    try {
      const response = await fetch(`${envConfig.backendUrl}/users/export`, {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(
          tr(
            `服务器错误（${response.status}）`,
            `Server error (${response.status})`,
          ),
        );
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "dazi-win-account.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      showErrorNotification(
        tr("导出失败：", "Export failed: ") +
          (e instanceof Error ? e.message : String(e)),
      );
    } finally {
      setExporting(false);
      hideLoaderBar();
    }
  };

  return (
    <Section
      title={tr("导出个人数据", "export personal data")}
      fa={{ icon: "fa-file-download" }}
      description=<>
        {tr(
          "下载你的账号信息、登录方式、偏好设置、个人最佳和全部打字成绩（JSON 文件）。",
          "Download your account info, sign in methods, settings, personal bests and all your typing results (a JSON file).",
        )}
      </>
      button={{
        text: tr("导出数据", "export data"),
        disabled: isExporting(),
        onClick: () => void download(),
      }}
    />
  );
}
