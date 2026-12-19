import { createSignal, For, Show } from "solid-js";

import type { AuthMethodInfo } from "../../../auth/providers/types";

import { addAuthMethod } from "../../../auth/actions";
import {
  getAuthMethodEmail,
  getThirdParties,
  hasOtherAuthMethods,
  isUsingAuthMethod,
  supportsPassword,
} from "../../../auth/state";
import { tr } from "../../../i18n";
import { Button } from "../../common/Button";
import { showRevokeAllTokensModal } from "../../modals/account-settings/ReauthConfirmModals";
import { showRemoveAuthMethodModal } from "../../modals/account-settings/RemoveAuthMethodModal";
import { showUpdateEmailModal } from "../../modals/account-settings/UpdateEmailModal";
import { showUpdatePasswordModal } from "../../modals/account-settings/UpdatePasswordModal";
import { hasEmail } from "./AccountTab";
import { Section } from "./utils";

export function AuthenticationTab() {
  return (
    <>
      <Show when={supportsPassword()}>
        <PasswordAuthentication />
      </Show>
      <For each={getThirdParties()}>
        {(thirdParty) => <ThirdPartyAuthentication thirdParty={thirdParty} />}
      </For>
      <RevokeAllTokens />
    </>
  );
}

function PasswordAuthentication() {
  return (
    <Section
      title={tr("邮箱密码登录", "email and password")}
      fa={{ icon: "fa-lock" }}
      description=<Show
        when={isUsingAuthMethod("password")}
        fallback={
          hasEmail()
            ? tr(
                "当前账号没有设置邮箱密码登录，请使用已绑定的第三方账号登录。",
                "This account doesn't use email and password. Sign in with a linked third party account.",
              )
            : tr(
                "你目前仅通过第三方账号（如微信）登录，账号未绑定邮箱，无需验证邮箱或修改密码。",
                "You only sign in with a third party account (eg. WeChat). No email is linked, so there's no email to verify or password to change.",
              )
        }
      >
        {tr(
          "修改登录邮箱或密码。修改后需要重新登录。",
          "Change your sign in email or password. You'll need to sign in again afterwards.",
        )}
      </Show>
    >
      <Show when={isUsingAuthMethod("password")}>
        <div class="flex flex-col gap-2">
          <AuthEmail authMethod="password" />
          <Button
            class="w-full"
            text={tr("修改邮箱", "update email")}
            onClick={() => showUpdateEmailModal()}
          />
          <Button
            class="w-full"
            text={tr("修改密码", "update password")}
            onClick={() => showUpdatePasswordModal()}
          />
          <Show when={hasOtherAuthMethods("password")}>
            <Button
              class="w-full"
              text={tr("移除密码登录", "remove password sign in")}
              onClick={() =>
                showRemoveAuthMethodModal({ authMethod: "password" })
              }
            />
          </Show>
        </div>
      </Show>
    </Section>
  );
}

function ThirdPartyAuthentication(props: { thirdParty: AuthMethodInfo }) {
  return (
    <Section
      title={props.thirdParty.display}
      fa={props.thirdParty.fa}
      description=<Show
        when={isUsingAuthMethod(props.thirdParty.id)}
        fallback=<>
          {tr(
            `绑定后可以用 ${props.thirdParty.display} 登录这个账号。`,
            `Link ${props.thirdParty.display} to sign in to this account with it.`,
          )}
        </>
      >
        {tr(
          `已绑定 ${props.thirdParty.display}。`,
          `${props.thirdParty.display} is linked.`,
        )}
        <Show when={!hasOtherAuthMethods(props.thirdParty.id)}>
          {tr(
            "这是你唯一的登录方式，至少需要保留一种。",
            " It's your only sign in method, you need to keep at least one.",
          )}
        </Show>
      </Show>
    >
      <div class="flex flex-col gap-2">
        <AuthEmail authMethod={props.thirdParty.id} />
        <Show
          when={isUsingAuthMethod(props.thirdParty.id)}
          fallback=<Button
            class="w-full"
            text={tr(
              `绑定${props.thirdParty.display}`,
              `link ${props.thirdParty.display}`,
            )}
            onClick={() => void addAuthMethod({ method: props.thirdParty.id })}
          />
        >
          <Button
            class="w-full"
            text={tr(
              `解绑${props.thirdParty.display}`,
              `unlink ${props.thirdParty.display}`,
            )}
            disabled={!hasOtherAuthMethods(props.thirdParty.id)}
            onClick={() =>
              showRemoveAuthMethodModal({ authMethod: props.thirdParty.id })
            }
          />
        </Show>
      </div>
    </Section>
  );
}

function AuthEmail(props: { authMethod: string }) {
  const [isRevealed, setIsRevealed] = createSignal(false);
  const email = () => getAuthMethodEmail(props.authMethod);

  return (
    <Show when={email()}>
      {(value) => (
        <Button
          variant="text"
          class="w-full p-1 font-mono"
          fa={{ icon: isRevealed() ? "fa-eye-slash" : "fa-eye" }}
          text={isRevealed() ? value() : obfuscateEmail(value())}
          balloon={{
            text: isRevealed()
              ? tr("点击隐藏", "click to hide")
              : tr("点击显示", "click to show"),
          }}
          onClick={() => setIsRevealed(!isRevealed())}
        />
      )}
    </Show>
  );
}

function obfuscateEmail(email: string): string {
  const atIndex = email.lastIndexOf("@");
  if (atIndex < 1) return maskAfterFirstCharacter(email);

  const domain = email.slice(atIndex + 1);
  const dotIndex = domain.lastIndexOf(".");
  const maskedDomain =
    dotIndex < 1
      ? maskAfterFirstCharacter(domain)
      : `${maskAfterFirstCharacter(domain.slice(0, dotIndex))}${domain.slice(dotIndex)}`;

  return `${maskAfterFirstCharacter(email.slice(0, atIndex))}@${maskedDomain}`;
}

function maskAfterFirstCharacter(value: string): string {
  if (value.length <= 1) return "\u2022".repeat(3);
  return `${value.slice(0, 1)}${"\u2022".repeat(value.length - 1)}`;
}

function RevokeAllTokens() {
  return (
    <Section
      title={tr("退出所有设备", "revoke all tokens")}
      fa={{ icon: "fa-user-slash" }}
      description=<>
        {tr(
          "让所有设备上的登录全部失效。如果你怀疑账号被他人登录，请使用此功能。",
          "Signs you out on every device. Do this if you think someone else has access to your account.",
        )}
        <br />
        <span class="text-error">
          {tr(
            "包括当前设备在内，都需要重新登录。",
            "You'll need to sign in again on every device, including this one.",
          )}
        </span>
      </>
      button={{
        text: tr("退出所有设备", "revoke all tokens"),
        class:
          "[--themable-button-bg:var(--error-color)] [--themable-button-text:var(--bg-color)]",
        onClick: () => showRevokeAllTokensModal(),
      }}
    />
  );
}
