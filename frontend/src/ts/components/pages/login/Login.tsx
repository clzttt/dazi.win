import { createForm } from "@tanstack/solid-form";
import { For, JSXElement, onMount, Show } from "solid-js";

import { AuthActionResult, signIn } from "../../../auth/actions";
import { getThirdParties } from "../../../auth/state";
import { tr } from "../../../i18n";
import {
  disableLoginPageInputs,
  enableLoginPageInputs,
  getLoginPageInputsEnabled,
} from "../../../states/login";
import { showModal } from "../../../states/modals";
import {
  showErrorNotification,
  showNoticeNotification,
} from "../../../states/notifications";
import { Button } from "../../common/Button";
import { Checkbox } from "../../common/form/Checkbox";
import { InputField } from "../../common/form/InputField";
import { SubmitButton } from "../../common/form/SubmitButton";
import { allFieldsMandatory } from "../../common/form/utils";
import { H3 } from "../../common/Headers";
import { Separator } from "../../common/Separator";

const SIGN_IN_TEXT: Record<string, string> = {
  google: tr("使用 Google 登录", "sign in with Google"),
  apple: tr("使用 Apple 登录", "sign in with Apple"),
  wechat: tr("微信扫码登录", "scan to sign in with WeChat"),
};

/** Why a third party sign in sent the user back here (Better Auth's
 * `?error=` codes). */
const REDIRECT_ERRORS: Record<string, string> = {
  access_denied: tr("你取消了授权", "You cancelled the authorization"),
  state_mismatch: tr("登录已过期，请重试", "Sign in expired, please try again"),
  please_restart_the_process: tr(
    "登录已过期，请重试",
    "Sign in expired, please try again",
  ),
  email_not_found: tr(
    "该账号没有提供邮箱，无法登录",
    "This account has no email, so you can't sign in with it",
  ),
  account_not_linked: tr(
    "该邮箱已注册，请先用原来的方式登录后再绑定",
    "This email is already registered. Sign in the way you did before, then link this account",
  ),
  unable_to_link_account: tr("无法绑定该账号", "Unable to link this account"),
  signup_disabled: tr("暂不开放注册", "Sign ups are disabled"),
  banned: tr("该账号已被停用", "This account is banned"),
};

/** A third party sign in that failed comes back with `?error=`: says why,
 * once. */
function showRedirectError(): void {
  const url = new URL(window.location.href);
  const error = url.searchParams.get("error");
  if (error === null) return;
  showErrorNotification(
    tr("第三方登录失败：", "Third party sign in failed: ") +
      (REDIRECT_ERRORS[error.toLowerCase()] ?? error),
  );
  url.searchParams.delete("error");
  url.searchParams.delete("error_description");
  window.history.replaceState(window.history.state, "", url);
}

export function Login(): JSXElement {
  onMount(showRedirectError);

  // the sign in action shows its own errors
  const trySignIn = async (
    auth: () => Promise<AuthActionResult>,
  ): Promise<void> => {
    disableLoginPageInputs();
    try {
      await auth();
    } finally {
      enableLoginPageInputs();
    }
  };

  const form = createForm(() => ({
    defaultValues: {
      email: "",
      password: "",
      rememberMe: true,
    },
    onSubmit: async ({ value }) =>
      await trySignIn(async () =>
        signIn({
          method: "password",
          email: value.email,
          password: value.password,
          rememberMe: value.rememberMe,
        }),
      ),
    onSubmitInvalid: () => {
      showNoticeNotification("Please fill in all fields");
    },
    validators: {
      onChange: allFieldsMandatory(),
    },
  }));

  return (
    <div class="grid w-full grid-cols-1 justify-center gap-2 sm:w-80">
      <H3
        text="login"
        fa={{
          icon: "fa-sign-in-alt",
        }}
        class="p-0"
      />
      <div class="grid grid-cols-1 gap-2">
        <For each={getThirdParties()}>
          {(thirdParty) => (
            <Button
              fa={thirdParty.fa}
              text={
                SIGN_IN_TEXT[thirdParty.id] ??
                tr(
                  `使用 ${thirdParty.display} 登录`,
                  `sign in with ${thirdParty.display}`,
                )
              }
              onClick={() =>
                void trySignIn(async () =>
                  signIn({
                    method: thirdParty.id,
                    rememberMe: form.getFieldValue("rememberMe"),
                  }),
                )
              }
              disabled={!getLoginPageInputsEnabled()}
            />
          )}
        </For>
      </div>
      <form
        class="grid w-full gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <Show when={getThirdParties().length > 0}>
          <Separator text="or" />
        </Show>
        <form.Field
          name="email"
          children={(field) => (
            <InputField
              field={field}
              placeholder="email"
              autocomplete="current-email"
              disabled={!getLoginPageInputsEnabled()}
            />
          )}
        />
        <form.Field
          name="password"
          children={(field) => (
            <InputField
              field={field}
              placeholder="password"
              type="password"
              autocomplete="current-password"
              disabled={!getLoginPageInputsEnabled()}
            />
          )}
        />
        <form.Field
          name="rememberMe"
          children={(field) => (
            <Checkbox
              field={field}
              disabled={!getLoginPageInputsEnabled()}
              label="remember me"
            />
          )}
        />

        <SubmitButton
          form={form}
          fa={{ icon: "fa-sign-in-alt" }}
          text="sign in"
          disabled={!getLoginPageInputsEnabled()}
        />
      </form>

      <Button
        text="forgot password?"
        variant="text"
        class="text justify-end text-xs"
        onClick={() => showModal("ForgotPassword")}
        disabled={!getLoginPageInputsEnabled()}
      />
    </div>
  );
}
