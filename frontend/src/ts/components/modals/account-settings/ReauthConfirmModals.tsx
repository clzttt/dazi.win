import { z } from "zod";

import Ape from "../../../ape";
import { pickReauthMethod, reauthenticate } from "../../../auth/actions";
import { isAuthenticated } from "../../../auth/state";
import { resetConfig } from "../../../config/lifecycle";
import { tr } from "../../../i18n";
import { resetPersonalBests } from "../../../queries/user";
import { setFreshSignInNeededFor } from "../../../states/account-settings";
import { showNoticeNotification } from "../../../states/notifications";
import { ExecReturn, showSimpleModal } from "../../../states/simple-modal";
import FileStorage from "../../../utils/file-storage";
import { reloadAfter } from "../../../utils/misc";
import { getPasswordSchema } from "../../common/form/utils";

export function showDeleteAccountModal(): void {
  showReauthConfirmModal({
    title: tr("删除账号", "Delete account"),
    buttonText: tr("删除", "delete"),
    confirmText: tr(
      "我明白我的全部数据都会被删除，且无法恢复。",
      "I understand that all my data will be deleted and that this cannot be undone.",
    ),
    action: async ({ withPassword }) => {
      showNoticeNotification(tr("正在删除全部数据…", "Deleting all data..."));
      const response = await Ape.users.delete();

      // a third party user's session is over a day old: the account
      // settings offer to sign in again, then they delete again
      if (response.status === 401 && !withPassword) {
        setFreshSignInNeededFor(tr("删除账号", "deleting your account"));
        return {
          status: "notice",
          message: tr(
            "登录已超过 24 小时，请先重新登录验证，再删除账号",
            "You signed in over 24 hours ago. Please sign in again before deleting your account",
          ),
          alwaysHide: true,
        };
      }

      if (response.status !== 200) {
        return {
          status: "error",
          message: tr("删除账号失败", "Failed to delete account"),
          notificationOptions: { response },
        };
      }
      reloadAfter(3);

      return {
        status: "success",
        message: tr("账号已删除，再见", "Account deleted, goodbye"),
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
    title: tr("退出所有设备", "Revoke all tokens"),
    confirmText: tr(
      "我明白所有设备（包括当前设备）都会退出登录。",
      "I understand this will sign me out of all devices, including this one.",
    ),
    buttonText: tr("全部退出", "revoke all"),
    action: async () => {
      const response = await Ape.users.revokeAllTokens();
      if (response.status !== 200) {
        return {
          status: "error",
          message: tr("退出所有设备失败", "Failed to revoke tokens"),
          notificationOptions: { response },
        };
      }

      reloadAfter(3);

      return {
        status: "success",
        message: tr("已退出所有设备", "Tokens revoked"),
      };
    },
  });
}

function showReauthConfirmModal(options: {
  title: string;
  buttonText: string;
  confirmText: string;
  /** `withPassword`: the user just proved presence with their password;
   * else (third parties only) only the session vouches for them */
  action: (context: { withPassword: boolean }) => Promise<ExecReturn>;
}): void {
  if (!isAuthenticated()) return;
  const reauthMethod = pickReauthMethod();
  if (reauthMethod === undefined) return;
  const withPassword = reauthMethod === "password";

  showSimpleModal({
    title: options.title,
    buttonText: options.buttonText,
    schema: z.object({
      // hidden and empty for a third party user
      password: withPassword ? getPasswordSchema() : z.string(),
      confirm: z.literal(true),
    }),
    inputs: {
      password: {
        placeholder: tr("当前密码", "current password"),
        type: "password",
        hidden: !withPassword,
      },
      confirm: {
        type: "checkbox",
        label: options.confirmText,
      },
    },

    execFn: async ({ password }) => {
      // a third party proves presence by signing in again, a page redirect
      // after which the action would never run: the confirmation and the
      // session do (the server refuses an old session where it matters)
      if (withPassword) {
        const reauth = await reauthenticate({ method: "password", password });
        if (reauth.status !== "success") {
          // reauthenticate already told the user
          return { status: reauth.status, showNotification: false };
        }
      }

      return options.action({ withPassword });
    },
  });
}
