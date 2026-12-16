import { createSignal, For, Show } from "solid-js";
import { envConfig } from "virtual:env-config";

import { getAuthUser, isUserVerified } from "../../../auth/state";
import { goToBillingPortal } from "../../../billing/actions";
import {
  describeMembership,
  describePurchase,
  useBillingEnabled,
} from "../../../billing/membership";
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
      title="账号信息"
      fa={{ icon: "fa-id-card" }}
      description=<div class="flex flex-col gap-1">
        <div>
          用户名：<span class="text-text">{getUserData()?.name}</span>
        </div>
        <Show
          when={hasEmail()}
          fallback=<div>
            你目前仅通过第三方账号（如微信）登录，账号未绑定邮箱，因此无需验证邮箱，也不能用邮箱找回密码。
          </div>
        >
          <div>
            邮箱：<span class="text-text">{getAuthUser()?.email}</span>
            {isUserVerified() ? "（已验证）" : "（未验证）"}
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
    if (!hasPortal()) return "了解 Pro 会员的权益和价格。";
    return isPro()
      ? "在 Creem 账单门户中取消续费、查看发票或更换付款方式。"
      : "在 Creem 账单门户中查看过往订单、付款记录和发票。";
  };

  return (
    <Section
      title="会员与账单"
      fa={{ icon: "fa-gem" }}
      description=<>
        当前：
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
                text: isPro() ? "管理订阅与账单" : "查看订单与账单",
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
                text: "了解 Pro",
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
      if (!response.ok) throw new Error(`服务器错误（${response.status}）`);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "dazi-win-account.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      showErrorNotification(
        `导出失败：${e instanceof Error ? e.message : String(e)}`,
      );
    } finally {
      setExporting(false);
      hideLoaderBar();
    }
  };

  return (
    <Section
      title="导出个人数据"
      fa={{ icon: "fa-file-download" }}
      description=<>
        下载你的账号信息、登录方式、偏好设置、个人最佳和全部打字成绩（JSON
        文件）。
      </>
      button={{
        text: "导出数据",
        disabled: isExporting(),
        onClick: () => void download(),
      }}
    />
  );
}
