import { createSignal, JSXElement, Show } from "solid-js";

import { signInAgain } from "../../../auth/actions";
import {
  getAuthMethodDisplay,
  getPreferredAuthMethod,
} from "../../../auth/state";
import { tr } from "../../../i18n";
import { getFreshSignInNeededFor } from "../../../states/account-settings";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";

/**
 * After the server refused an action for an old sign in (a third party user
 * can't prove presence in place): signs in again with the third party, back
 * to this page, where the action then goes through.
 */
export function FreshSignInNotice(): JSXElement {
  const [isRedirecting, setRedirecting] = createSignal(false);
  const methodName = (): string =>
    getAuthMethodDisplay(getPreferredAuthMethod("password") ?? "");

  return (
    <Show when={getFreshSignInNeededFor()}>
      {(action) => (
        <div class="grid items-center gap-4 rounded p-4 ring-4 ring-sub-alt md:grid-cols-[1fr_auto]">
          <div class="grid grid-cols-[auto_1fr] items-center gap-4">
            <Fa icon="fa-user-clock" class="text-4xl text-sub" />
            <div>
              {tr(
                `登录已超过 24 小时，为了账号安全，${action()}前需要重新验证身份。`,
                `You signed in over 24 hours ago. For your account's security, please verify it's you before ${action()}.`,
              )}
              <div class="text-em-sm text-sub">
                {tr(
                  "重新登录后会回到这里，再操作一次即可。",
                  "You'll come back here after signing in, then just try again.",
                )}
              </div>
            </div>
          </div>
          <Button
            class="px-4"
            text={tr(
              `用${methodName()}重新登录验证`,
              `sign in again with ${methodName()}`,
            )}
            disabled={isRedirecting()}
            onClick={() => {
              setRedirecting(true);
              void signInAgain().finally(() => setRedirecting(false));
            }}
          />
        </div>
      )}
    </Show>
  );
}
