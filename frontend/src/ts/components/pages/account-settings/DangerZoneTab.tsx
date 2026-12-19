import { Show } from "solid-js";

import { tr } from "../../../i18n";
import { getUserData } from "../../../queries/user";
import { showDeleteAccountModal } from "../../modals/account-settings/ReauthConfirmModals";
import { Section } from "./utils";

/** A subscription that would go on charging after the account is gone. */
function hasRenewingSubscription(): boolean {
  const membership = getUserData()?.membership;
  return (
    membership?.isPro === true &&
    membership.currentPeriodEnd !== undefined &&
    membership.cancelAtPeriodEnd !== true
  );
}

export function DangerZoneTab() {
  return <DeleteAccount />;
}

function DeleteAccount() {
  return (
    <Section
      title={tr("删除账号", "delete account")}
      fa={{ icon: "fa-trash" }}
      description=<>
        {tr(
          "永久删除你的账号，以及与之相关的全部数据：成绩、个人最佳、偏好设置和登录方式。",
          "Deletes your account and all data connected to it: results, personal bests, settings and sign in methods.",
        )}
        <br />
        <span class="text-error">
          {tr("此操作无法撤销！", "This cannot be undone!")}
        </span>
        <Show when={hasRenewingSubscription()}>
          <br />
          <span class="text-error">
            {tr(
              "你的 Pro 订阅仍会自动续费：删除账号不会取消订阅，请先在「账号」页的「会员与账单」中取消。",
              'Your Pro subscription still renews automatically: deleting your account won\'t cancel it. Cancel it first under "membership and billing" on the account tab.',
            )}
          </span>
        </Show>
      </>
      button={{
        text: tr("删除账号", "delete account"),
        class:
          "[--themable-button-bg:var(--error-color)] [--themable-button-text:var(--bg-color)]",
        onClick: () => showDeleteAccountModal(),
      }}
    />
  );
}
