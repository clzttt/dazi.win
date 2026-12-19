import { createSignal, JSXElement, Show } from "solid-js";

import { sendVerificationEmail } from "../../../auth/actions";
import { isUserVerified } from "../../../auth/state";
import { tr } from "../../../i18n";
import { cn } from "../../../utils/cn";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

export function VerifyNotice(props: { class?: string }): JSXElement {
  const [isProcessing, setProcessing] = createSignal(false);

  const resendVerificationEmail = () => {
    setProcessing(true);
    void sendVerificationEmail().finally(() => setProcessing(false));
  };
  return (
    <Show when={!isUserVerified()}>
      <div
        class={cn(
          `grid items-center gap-4 rounded p-4 ring-4 ring-sub-alt md:grid-cols-[1fr_auto] ${props.class ?? ""}`,
        )}
      >
        <div class="grid grid-cols-[auto_1fr] items-center gap-4">
          <Fa icon="fa-exclamation-triangle" class="text-4xl text-sub" />
          <div>
            {tr(
              "你的邮箱还没有验证",
              "Your email address is still not verified",
            )}
            <div class="text-em-sm text-sub">
              {tr(
                "请点击验证邮件中的链接；没收到可以重新发送。",
                "Please click the link in the verification email. Didn't get it? Resend it.",
              )}
            </div>
          </div>
        </div>
        <Button
          class="px-4"
          text={tr("重新发送验证邮件", "resend verification email")}
          disabled={isProcessing()}
          onClick={resendVerificationEmail}
        />
      </div>
    </Show>
  );
}
