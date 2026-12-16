import { beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

import type { SimpleModalConfig } from "../../../../src/ts/states/simple-modal";

const { ape, actions, modal } = vi.hoisted(() => ({
  ape: { users: { delete: vi.fn(), revokeAllTokens: vi.fn() } },
  actions: {
    // the user's reauth method: "password", or a third party
    method: "wechat",
    pickReauthMethod: vi.fn(),
    reauthenticate: vi.fn(),
  },
  // oxlint-disable-next-line typescript/no-explicit-any
  modal: { config: undefined as SimpleModalConfig<any> | undefined },
}));

vi.mock("../../../../src/ts/ape", () => ({ default: ape }));
vi.mock("../../../../src/ts/auth/actions", () => ({
  pickReauthMethod: actions.pickReauthMethod,
  reauthenticate: actions.reauthenticate,
}));
vi.mock("../../../../src/ts/auth/state", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isAuthenticated: () => true,
}));
vi.mock("../../../../src/ts/states/simple-modal", () => ({
  // oxlint-disable-next-line typescript/no-explicit-any
  showSimpleModal: (config: SimpleModalConfig<any>) => {
    modal.config = config;
  },
}));
vi.mock("../../../../src/ts/states/notifications", () => ({
  showNoticeNotification: vi.fn(),
}));
vi.mock("../../../../src/ts/utils/misc", () => ({ reloadAfter: vi.fn() }));
vi.mock("../../../../src/ts/config/lifecycle", () => ({
  resetConfig: vi.fn(),
}));
vi.mock("../../../../src/ts/queries/user", () => ({
  resetPersonalBests: vi.fn(),
}));
vi.mock("../../../../src/ts/utils/file-storage", () => ({
  default: { deleteFile: vi.fn() },
}));

import {
  showDeleteAccountModal,
  showRevokeAllTokensModal,
} from "../../../../src/ts/components/modals/account-settings/ReauthConfirmModals";
import {
  getFreshSignInNeededFor,
  setFreshSignInNeededFor,
} from "../../../../src/ts/states/account-settings";

/** Submits the open modal as the user would: the password field (hidden
 * for a third party user) and the ticked confirmation. */
async function submit(password = ""): Promise<unknown> {
  const config = modal.config;
  if (config === undefined) throw new Error("no modal shown");
  const values = { password, confirm: true };
  // the form validates against the schema before running execFn
  const schema = config.schema as z.ZodTypeAny;
  expect(schema.safeParse(values).success).toBe(true);
  return config.execFn(values);
}

describe("reauth confirm modals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    modal.config = undefined;
    setFreshSignInNeededFor(undefined);
    actions.method = "wechat";
    actions.pickReauthMethod.mockImplementation(() => actions.method);
    actions.reauthenticate.mockResolvedValue({ status: "success" });
    ape.users.delete.mockResolvedValue({ status: 200, body: {} });
    ape.users.revokeAllTokens.mockResolvedValue({ status: 200, body: {} });
  });

  describe("a third party user", () => {
    it("deletes the account without the redirecting reauth", async () => {
      showDeleteAccountModal();
      expect(await submit()).toMatchObject({ status: "success" });

      expect(actions.reauthenticate).not.toHaveBeenCalled();
      expect(ape.users.delete).toHaveBeenCalledOnce();
    });

    it("offers to sign in again when the session is too old", async () => {
      ape.users.delete.mockResolvedValue({
        status: 401,
        body: { message: "请重新登录后再删除账号" },
      });

      showDeleteAccountModal();
      expect(await submit()).toMatchObject({
        status: "notice",
        alwaysHide: true,
      });

      expect(actions.reauthenticate).not.toHaveBeenCalled();
      expect(getFreshSignInNeededFor()).toBe("删除账号");
    });

    it("signs out every device without the redirecting reauth", async () => {
      showRevokeAllTokensModal();
      expect(await submit()).toMatchObject({ status: "success" });

      expect(actions.reauthenticate).not.toHaveBeenCalled();
      expect(ape.users.revokeAllTokens).toHaveBeenCalledOnce();
    });
  });

  describe("a password user", () => {
    beforeEach(() => {
      actions.method = "password";
    });

    it("checks the password before deleting", async () => {
      showDeleteAccountModal();
      await submit("Passw0rd!");

      expect(actions.reauthenticate).toHaveBeenCalledWith({
        method: "password",
        password: "Passw0rd!",
      });
      expect(ape.users.delete).toHaveBeenCalledOnce();
    });

    it("deletes nothing with a wrong password", async () => {
      actions.reauthenticate.mockResolvedValue({ status: "notice" });

      showDeleteAccountModal();
      expect(await submit("wrong")).toMatchObject({ status: "notice" });
      expect(ape.users.delete).not.toHaveBeenCalled();
    });

    it("needs the password", () => {
      showDeleteAccountModal();
      const schema = modal.config?.schema as z.ZodTypeAny;
      expect(schema.safeParse({ password: "", confirm: true }).success).toBe(
        false,
      );
    });
  });
});
