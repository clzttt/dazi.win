import { beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

import type { SimpleModalConfig } from "../../../../src/ts/states/simple-modal";

const { actions, modal } = vi.hoisted(() => ({
  actions: {
    pickReauthMethod: vi.fn(),
    removeAuthMethod: vi.fn(),
  },
  // oxlint-disable-next-line typescript/no-explicit-any
  modal: { config: undefined as SimpleModalConfig<any> | undefined },
}));

vi.mock("../../../../src/ts/auth/actions", () => actions);
vi.mock("../../../../src/ts/auth/state", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isAuthenticated: () => true,
  hasOtherAuthMethods: () => true,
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

import { showRemoveAuthMethodModal } from "../../../../src/ts/components/modals/account-settings/RemoveAuthMethodModal";

async function submit(values: {
  password: string;
  checked: boolean;
}): Promise<unknown> {
  const config = modal.config;
  if (config === undefined) throw new Error("no modal shown");
  expect((config.schema as z.ZodTypeAny).safeParse(values).success).toBe(true);
  return config.execFn(values);
}

describe("remove auth method modal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    modal.config = undefined;
    actions.removeAuthMethod.mockResolvedValue({ status: "success" });
  });

  it("unlinks a third party for a third party user, without a password", async () => {
    // signs in with Google and WeChat
    actions.pickReauthMethod.mockReturnValue("google");

    showRemoveAuthMethodModal({ authMethod: "wechat" });
    expect(await submit({ password: "", checked: false })).toMatchObject({
      status: "success",
    });

    expect(actions.removeAuthMethod).toHaveBeenCalledWith("wechat", undefined);
  });

  it("removes the password, proving presence with the session", async () => {
    actions.pickReauthMethod.mockReturnValue("wechat");

    showRemoveAuthMethodModal({ authMethod: "password" });
    await submit({ password: "", checked: true });

    expect(actions.removeAuthMethod).toHaveBeenCalledWith(
      "password",
      undefined,
    );
  });

  it("checks the password of a password user", async () => {
    actions.pickReauthMethod.mockReturnValue("password");

    showRemoveAuthMethodModal({ authMethod: "wechat" });
    await submit({ password: "Passw0rd!", checked: false });

    expect(actions.removeAuthMethod).toHaveBeenCalledWith(
      "wechat",
      "Passw0rd!",
    );
  });
});
