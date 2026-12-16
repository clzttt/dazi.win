import { showDeleteAccountModal } from "../../modals/account-settings/ReauthConfirmModals";
import { Section } from "./utils";

export function DangerZoneTab() {
  return <DeleteAccount />;
}

function DeleteAccount() {
  return (
    <Section
      title="删除账号"
      fa={{ icon: "fa-trash" }}
      description=<>
        永久删除你的账号，以及与之相关的全部数据：成绩、个人最佳、偏好设置和登录方式。
        <br />
        <span class="text-error">此操作无法撤销！</span>
      </>
      button={{
        text: "删除账号",
        class:
          "[--themable-button-bg:var(--error-color)] [--themable-button-text:var(--bg-color)]",
        onClick: () => showDeleteAccountModal(),
      }}
    />
  );
}
