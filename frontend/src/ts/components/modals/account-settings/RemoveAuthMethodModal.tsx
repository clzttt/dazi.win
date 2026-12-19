import { z } from "zod";

import { pickReauthMethod, removeAuthMethod } from "../../../auth/actions";
import {
  getAuthMethodDisplay,
  getThirdParties,
  hasOtherAuthMethods,
  isAuthenticated,
} from "../../../auth/state";
import { tr } from "../../../i18n";
import { showNoticeNotification } from "../../../states/notifications";
import { showSimpleModal } from "../../../states/simple-modal";
import { getPasswordSchema } from "../../common/form/utils";

export function showRemoveAuthMethodModal(options: {
  /** a third party id, or `"password"` */
  authMethod: string;
}): void {
  if (!isAuthenticated()) return;

  //check there is at least one authentication remaining
  const hasRemainingAuth = hasOtherAuthMethods(options.authMethod);

  if (!hasRemainingAuth) {
    showNoticeNotification(
      tr(
        "至少需要保留一种登录方式",
        "You need to keep at least one sign in method",
      ),
    );
    return;
  }

  const reauthMethod = pickReauthMethod(options.authMethod);
  if (reauthMethod === undefined) return;
  const withPassword = reauthMethod === "password";

  const methodDisplay = getAuthMethodDisplay(options.authMethod);

  showSimpleModal({
    title:
      options.authMethod === "password"
        ? tr("移除密码登录", "Remove password sign in")
        : tr(`解绑${methodDisplay}`, `Unlink ${methodDisplay}`),
    buttonText:
      options.authMethod === "password"
        ? tr("移除", "remove")
        : tr("解绑", "unlink"),
    buttonAlwaysEnabled: options.authMethod !== "password",
    schema: z.object({
      // hidden and empty for a third party user
      password: withPassword ? getPasswordSchema() : z.string(),
      // asked only when removing the password
      checked:
        options.authMethod === "password" ? z.literal(true) : z.boolean(),
    }),
    inputs: {
      password: {
        placeholder: tr("当前密码", "current password"),
        type: "password",
        hidden: !withPassword,
      },
      checked: {
        type: "checkbox",
        label: ((parties: string) =>
          tr(
            `我明白如果我的${parties}账号丢失或被停用，我将无法再登录这个账号。`,
            `I understand that if I lose access to my ${parties} account or it gets disabled, I won't be able to sign in to this account anymore.`,
          ))(
          getThirdParties()
            .map((it) => it.display)
            .join("/"),
        ),
        hidden: options.authMethod !== "password",
      },
    },

    execFn: async ({ password }) => {
      // shows its own notifications. A third party proves presence by the
      // session: signing in again would redirect away before the unlink
      const result = await removeAuthMethod(
        options.authMethod,
        withPassword ? password : undefined,
      );
      return { status: result.status, showNotification: false };
    },
  });
}
