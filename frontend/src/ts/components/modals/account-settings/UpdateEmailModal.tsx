import { UserEmailSchema } from "@monkeytype/schemas/users";
import { z } from "zod";

import Ape from "../../../ape";
import { reauthenticate, signOut } from "../../../auth/actions";
import { isAuthenticated, isUsingPasswordAuth } from "../../../auth/state";
import { tr } from "../../../i18n";
import { showNoticeNotification } from "../../../states/notifications";
import { showSimpleModal } from "../../../states/simple-modal";
import { getPasswordSchema } from "../../common/form/utils";

export function showUpdateEmailModal(): void {
  if (!isAuthenticated()) return;
  if (!isUsingPasswordAuth()) {
    showNoticeNotification(
      tr(
        "该账号没有设置邮箱密码登录",
        "This account doesn't use email and password",
      ),
    );
    return;
  }

  showSimpleModal({
    title: tr("修改邮箱", "update email"),
    buttonText: tr("修改", "update"),
    schema: z.object({
      password: getPasswordSchema(),
      email: UserEmailSchema,
      emailConfirm: UserEmailSchema,
    }),
    inputs: {
      password: {
        placeholder: tr("当前密码", "current password"),
        type: "password",
      },
      email: {
        type: "text",
        placeholder: tr("新邮箱", "new email"),
      },
      emailConfirm: {
        type: "text",
        placeholder: tr("再次输入新邮箱", "confirm new email"),
      },
    },

    execFn: async ({ password, email, emailConfirm }) => {
      if (email !== emailConfirm) {
        return {
          status: "notice",
          message: tr("两次输入的邮箱不一致", "Emails don't match"),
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
          message: tr("修改邮箱失败", "Failed to update email"),
          notificationOptions: { response },
        };
      }

      signOut();

      return {
        status: "success",
        message: tr(
          "邮箱已修改，所有设备都已退出。请查收验证邮件，并用新邮箱重新登录",
          "Email updated and signed out everywhere. Check your inbox for a verification email and sign in with your new email",
        ),
      };
    },
  });
}
