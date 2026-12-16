import { z } from "zod";

import Ape from "../../../ape";
import { pickReauthMethod, reauthenticate } from "../../../auth/actions";
import { isAuthenticated } from "../../../auth/state";
import { resetConfig } from "../../../config/lifecycle";
import { resetPersonalBests } from "../../../queries/user";
import { showNoticeNotification } from "../../../states/notifications";
import { ExecReturn, showSimpleModal } from "../../../states/simple-modal";
import FileStorage from "../../../utils/file-storage";
import { reloadAfter } from "../../../utils/misc";
import { getPasswordSchema } from "../../common/form/utils";

export function showDeleteAccountModal(): void {
  showReauthConfirmModal({
    title: "删除账号",
    buttonText: "删除",
    confirmText: "我明白我的全部数据都会被删除，且无法恢复。",
    action: async () => {
      showNoticeNotification("正在删除全部数据…");
      const response = await Ape.users.delete();

      if (response.status !== 200) {
        return {
          status: "error",
          message: "删除账号失败",
          notificationOptions: { response },
        };
      }
      reloadAfter(3);

      return {
        status: "success",
        message: "账号已删除，再见",
      };
    },
  });
}

export function showOptOutOfLeaderboardsModal(): void {
  showReauthConfirmModal({
    title: "Opt out of leaderboards",
    buttonText: "opt out",
    confirmText: `I understand that my account will be removed from all leaderboards and that this cannot be undone.`,

    action: async () => {
      const response = await Ape.users.optOutOfLeaderboards();
      if (response.status !== 200) {
        return {
          status: "error",
          message: "Failed to opt out",
          notificationOptions: { response },
        };
      }

      reloadAfter(3);

      return {
        status: "success",
        message: "Leaderboards opt out successful",
      };
    },
  });
}

export function showResetAccountModal(): void {
  showReauthConfirmModal({
    title: "Reset account",
    buttonText: "reset",
    confirmText: `I understand that my account will be completely reset and that this cannot be undone.`,
    action: async () => {
      showNoticeNotification("Resetting settings...");
      await resetConfig();
      await FileStorage.deleteFile("LocalBackgroundFile");
      await FileStorage.deleteFile("LocalFontFamilyFile");

      showNoticeNotification("Resetting account...");
      const response = await Ape.users.reset();
      if (response.status !== 200) {
        return {
          status: "error",
          message: "Failed to reset account",
          notificationOptions: { response },
        };
      }

      reloadAfter(3);

      return {
        status: "success",
        message: "Account reset",
      };
    },
  });
}

export function showResetPersonalBestsModal(): void {
  showReauthConfirmModal({
    title: "Reset personal bests",
    buttonText: "reset",
    confirmText: `I understand that all my personal bests will be deleted and that this cannot be undone.`,
    action: async () => {
      const response = await Ape.users.deletePersonalBests();
      if (response.status !== 200) {
        return {
          status: "error",
          message: "Failed to reset personal bests",
          notificationOptions: { response },
        };
      }

      resetPersonalBests();

      return {
        status: "success",
        message: "Personal bests reset",
      };
    },
  });
}

export function showRevokeAllTokensModal() {
  showReauthConfirmModal({
    title: "退出所有设备",
    confirmText: "我明白所有设备（包括当前设备）都会退出登录。",
    buttonText: "全部退出",
    action: async () => {
      const response = await Ape.users.revokeAllTokens();
      if (response.status !== 200) {
        return {
          status: "error",
          message: "退出所有设备失败",
          notificationOptions: { response },
        };
      }

      reloadAfter(3);

      return {
        status: "success",
        message: "已退出所有设备",
      };
    },
  });
}

function showReauthConfirmModal(options: {
  title: string;
  buttonText: string;
  confirmText: string;
  action: () => Promise<ExecReturn>;
}): void {
  if (!isAuthenticated()) return;
  const reauthMethod = pickReauthMethod();
  if (reauthMethod === undefined) return;
  const withPassword = reauthMethod === "password";

  showSimpleModal({
    title: options.title,
    buttonText: withPassword
      ? options.buttonText
      : `重新验证后${options.buttonText}`,
    schema: z.object({
      password: getPasswordSchema(),
      confirm: z.literal(true),
    }),
    inputs: {
      password: {
        placeholder: "当前密码",
        type: "password",
        hidden: !withPassword,
      },
      confirm: {
        type: "checkbox",
        label: options.confirmText,
      },
    },

    execFn: async ({ password }) => {
      const reauth = await reauthenticate(
        withPassword
          ? { method: "password", password }
          : { method: reauthMethod },
      );
      if (reauth.status !== "success") {
        // reauthenticate already told the user
        return { status: reauth.status, showNotification: false };
      }

      return options.action();
    },
  });
}
