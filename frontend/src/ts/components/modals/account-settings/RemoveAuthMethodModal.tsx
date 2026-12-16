import { z } from "zod";

import { pickReauthMethod, removeAuthMethod } from "../../../auth/actions";
import {
  getAuthMethodDisplay,
  getThirdParties,
  hasOtherAuthMethods,
  isAuthenticated,
} from "../../../auth/state";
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
    showNoticeNotification("至少需要保留一种登录方式");
    return;
  }

  const reauthMethod = pickReauthMethod(options.authMethod);
  if (reauthMethod === undefined) return;
  const withPassword = reauthMethod === "password";

  const methodDisplay = getAuthMethodDisplay(options.authMethod);

  showSimpleModal({
    title: `解绑${methodDisplay}`,
    buttonText: options.authMethod !== "password" ? "解绑" : "重新验证后解绑",
    buttonAlwaysEnabled: options.authMethod !== "password",
    schema: z.object({
      password: getPasswordSchema(),
      checked: z.literal(true),
    }),
    inputs: {
      password: {
        placeholder: "当前密码",
        type: "password",
        hidden: !withPassword,
      },
      checked: {
        type: "checkbox",
        label: `我明白如果我的${getThirdParties()
          .map((it) => it.display)
          .join("/")}账号丢失或被停用，我将无法再登录这个账号。`,
        hidden: options.authMethod !== "password",
      },
    },

    execFn: async ({ password }) => {
      // shows its own notifications
      const result = await removeAuthMethod(
        options.authMethod,
        withPassword
          ? { method: "password", password }
          : { method: reauthMethod },
      );
      return { status: result.status, showNotification: false };
    },
  });
}
