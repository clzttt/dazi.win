import { beforeEach, describe, expect, it, vi } from "vitest";

const { ape, system } = vi.hoisted(() => ({
  ape: {
    users: {
      create: vi.fn(),
      delete: vi.fn(),
      verificationEmail: vi.fn(),
    },
  },
  system: {
    cancelSignUp: vi.fn(),
    createProviderUser: vi.fn(),
    finishSignUp: vi.fn(),
  },
}));

vi.mock("../../src/ts/ape", () => ({ default: ape }));
vi.mock("../../src/ts/states/notifications", () => ({
  addNotificationWithLevel: vi.fn(),
  showErrorNotification: vi.fn(),
  showNoticeNotification: vi.fn(),
  showSuccessNotification: vi.fn(),
}));
vi.mock("../../src/ts/auth/system", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...system,
}));
vi.mock("../../src/ts/auth/state", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isAuthAvailable: () => true,
}));

import { signUp } from "../../src/ts/auth/actions";
import { AuthError } from "../../src/ts/auth/providers/types";

const user = { uid: "uid", email: "a@b.c", emailVerified: false, methods: [] };

describe("signUp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    system.createProviderUser.mockResolvedValue(user);
    system.cancelSignUp.mockResolvedValue(undefined);
    ape.users.delete.mockResolvedValue({ status: 200, body: {} });
    ape.users.verificationEmail.mockResolvedValue({ status: 200, body: {} });
  });

  it("creates the user, then its profile", async () => {
    ape.users.create.mockResolvedValue({ status: 200, body: {} });

    expect(await signUp("name", "a@b.c", "Passw0rd!", "token")).toEqual({
      status: "success",
    });
    expect(system.finishSignUp).toHaveBeenCalled();
    expect(ape.users.delete).not.toHaveBeenCalled();
  });

  it("deletes the new user when its profile can't be created", async () => {
    ape.users.create.mockResolvedValue({
      status: 409,
      body: { message: "该用户名已被占用" },
    });

    expect(await signUp("name", "a@b.c", "Passw0rd!", "token")).toEqual({
      status: "error",
    });
    expect(ape.users.delete).toHaveBeenCalledOnce();
    expect(system.cancelSignUp).toHaveBeenCalled();
    // deleted while still signed in
    expect(ape.users.delete.mock.invocationCallOrder[0]).toBeLessThan(
      system.cancelSignUp.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("still cancels when deleting fails", async () => {
    ape.users.create.mockRejectedValue(new Error("offline"));
    ape.users.delete.mockRejectedValue(new Error("offline"));

    expect(await signUp("name", "a@b.c", "Passw0rd!", "token")).toEqual({
      status: "error",
    });
    expect(system.cancelSignUp).toHaveBeenCalled();
  });

  it("deletes nothing when the provider refused the sign up", async () => {
    system.createProviderUser.mockRejectedValue(
      new AuthError("emailInUse", "该邮箱已被注册"),
    );

    expect(await signUp("name", "a@b.c", "Passw0rd!", "token")).toEqual({
      status: "error",
    });
    expect(ape.users.create).not.toHaveBeenCalled();
    expect(ape.users.delete).not.toHaveBeenCalled();
    expect(system.cancelSignUp).toHaveBeenCalled();
  });
});
