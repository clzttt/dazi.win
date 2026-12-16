import { UserEmailSchema } from "@monkeytype/schemas/users";
import { z } from "zod";

import Ape from "../../../ape";
import { reauthenticate, signOut } from "../../../auth/actions";
import { isAuthenticated, isUsingPasswordAuth } from "../../../auth/state";
import { showNoticeNotification } from "../../../states/notifications";
import { showSimpleModal } from "../../../states/simple-modal";
import { getPasswordSchema } from "../../common/form/utils";

export function showUpdateEmailModal(): void {
  if (!isAuthenticated()) return;
  if (!isUsingPasswordAuth()) {
    showNoticeNotification("该账号没有设置邮箱密码登录");
    return;
  }

  showSimpleModal({
    title: "修改邮箱",
    buttonText: "修改",
    schema: z.object({
      password: getPasswordSchema(),
      email: UserEmailSchema,
      emailConfirm: UserEmailSchema,
    }),
    inputs: {
      password: {
        placeholder: "当前密码",
        type: "password",
      },
      email: {
        type: "text",
        placeholder: "新邮箱",
      },
      emailConfirm: {
        type: "text",
        placeholder: "再次输入新邮箱",
      },
    },

    execFn: async ({ password, email, emailConfirm }) => {
      if (email !== emailConfirm) {
        return {
          status: "notice",
          message: "两次输入的邮箱不一致",
        };
      }

      const reauth = await reauthenticate({ method: "password", password });
      if (reauth.status !== "success") {
        // reauthenticate already told the user
        return { status: reauth.status, showNotification: false };
      }

      const response = await Ape.users.updateEmail({
        body: {
          newEmail: email,
          previousEmail: reauth.user.email as string,
        },
      });

      if (response.status !== 200) {
        return {
          status: "error",
          message: "修改邮箱失败",
          notificationOptions: { response },
        };
      }

      signOut();

      return {
        status: "success",
        message:
          "邮箱已修改，所有设备都已退出。请查收验证邮件，并用新邮箱重新登录",
      };
    },
  });
}
