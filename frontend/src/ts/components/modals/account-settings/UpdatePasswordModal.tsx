import { z } from "zod";

import Ape from "../../../ape";
import { reauthenticate, signOut } from "../../../auth/actions";
import { isAuthenticated, isUsingPasswordAuth } from "../../../auth/state";
import { tr } from "../../../i18n";
import { showNoticeNotification } from "../../../states/notifications";
import { showSimpleModal } from "../../../states/simple-modal";
import { getPasswordSchema } from "../../common/form/utils";

export function showUpdatePasswordModal(): void {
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
    title: tr("修改密码", "update password"),
    schema: z.object({
      previousPass: getPasswordSchema(),
      newPassword: getPasswordSchema({ isNew: true }),
      newPassConfirm: getPasswordSchema({ isNew: true }),
    }),
    inputs: {
      previousPass: {
        placeholder: tr("当前密码", "current password"),
        type: "password",
      },
      newPassword: {
        placeholder: tr("新密码", "new password"),
        type: "password",
      },
      newPassConfirm: {
        placeholder: tr("再次输入新密码", "confirm new password"),
        type: "password",
      },
    },
    buttonText: tr("修改", "update"),
    execFn: async ({ previousPass, newPassword, newPassConfirm }) => {
      if (newPassword !== newPassConfirm) {
        return {
          status: "notice",
          message: tr("两次输入的新密码不一致", "New passwords don't match"),
        };
      }

      if (newPassword === previousPass) {
        return {
          status: "notice",
          message: tr(
            "新密码不能与当前密码相同",
            "New password must be different from the current one",
          ),
        };
      }

      const reauth = await reauthenticate({
        method: "password",
        password: previousPass,
      });
      if (reauth.status !== "success") {
        // reauthenticate already told the user
        return { status: reauth.status, showNotification: false };
      }

      const response = await Ape.users.updatePassword({
        body: { newPassword },
      });

      if (response.status !== 200) {
        return {
          status: "error",
          message: tr("修改密码失败", "Failed to update password"),
          notificationOptions: { response },
        };
      }

      signOut();

      return {
        status: "success",
        message: tr(
          "密码已修改，所有设备都已退出。请用新密码重新登录",
          "Password updated and signed out everywhere. Please sign in with your new password",
        ),
      };
    },
  });
}
