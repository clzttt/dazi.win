import { createForm } from "@tanstack/solid-form";
import { For, JSXElement, onMount, Show } from "solid-js";

import { AuthActionResult, signIn } from "../../../auth/actions";
import { getThirdParties } from "../../../auth/state";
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
  google: "使用 Google 登录",
  apple: "使用 Apple 登录",
  wechat: "微信扫码登录",
};

/** Why a third party sign in sent the user back here (Better Auth's
 * `?error=` codes). */
const REDIRECT_ERRORS: Record<string, string> = {
  access_denied: "你取消了授权",
  state_mismatch: "登录已过期，请重试",
  please_restart_the_process: "登录已过期，请重试",
  email_not_found: "该账号没有提供邮箱，无法登录",
  account_not_linked: "该邮箱已注册，请先用原来的方式登录后再绑定",
  unable_to_link_account: "无法绑定该账号",
  signup_disabled: "暂不开放注册",
  banned: "该账号已被停用",
};

/** A third party sign in that failed comes back with `?error=`: says why,
 * once. */
function showRedirectError(): void {
  const url = new URL(window.location.href);
  const error = url.searchParams.get("error");
  if (error === null) return;
  showErrorNotification(
    `第三方登录失败：${REDIRECT_ERRORS[error.toLowerCase()] ?? error}`,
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
                SIGN_IN_TEXT[thirdParty.id] ?? `使用 ${thirdParty.display} 登录`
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
