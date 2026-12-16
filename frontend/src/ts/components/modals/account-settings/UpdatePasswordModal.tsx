import { z } from "zod";

import Ape from "../../../ape";
import { reauthenticate, signOut } from "../../../auth/actions";
import { isAuthenticated, isUsingPasswordAuth } from "../../../auth/state";
import { showNoticeNotification } from "../../../states/notifications";
import { showSimpleModal } from "../../../states/simple-modal";
import { getPasswordSchema } from "../../common/form/utils";

export function showUpdatePasswordModal(): void {
  if (!isAuthenticated()) return;
  if (!isUsingPasswordAuth()) {
    showNoticeNotification("该账号没有设置邮箱密码登录");
    return;
  }
  showSimpleModal({
    title: "修改密码",
    schema: z.object({
      previousPass: getPasswordSchema(),
      newPassword: getPasswordSchema({ isNew: true }),
      newPassConfirm: getPasswordSchema({ isNew: true }),
    }),
    inputs: {
      previousPass: {
        placeholder: "当前密码",
        type: "password",
      },
      newPassword: {
        placeholder: "新密码",
        type: "password",
      },
      newPassConfirm: {
        placeholder: "再次输入新密码",
        type: "password",
      },
    },
    buttonText: "修改",
    execFn: async ({ previousPass, newPassword, newPassConfirm }) => {
      if (newPassword !== newPassConfirm) {
        return {
          status: "notice",
          message: "两次输入的新密码不一致",
        };
      }

      if (newPassword === previousPass) {
        return {
          status: "notice",
          message: "新密码不能与当前密码相同",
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
          message: "修改密码失败",
          notificationOptions: { response },
        };
      }

      signOut();

      return {
        status: "success",
        message: "密码已修改，所有设备都已退出。请用新密码重新登录",
      };
    },
  });
}
