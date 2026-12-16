import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { forgotPasswordEmail, notice } = vi.hoisted(() => ({
  forgotPasswordEmail: vi.fn(),
  notice: vi.fn(),
}));

vi.mock("virtual:env-config", async (importOriginal) => ({
  envConfig: {
    ...(await importOriginal<{ envConfig: object }>()).envConfig,
    turnstileSiteKey: "",
  },
}));
vi.mock("../../../src/ts/ape", () => ({
  default: { users: { forgotPasswordEmail } },
}));
vi.mock("../../../src/ts/states/notifications", () => ({
  showNoticeNotification: notice,
  showErrorNotification: vi.fn(),
  showSuccessNotification: vi.fn(),
}));

import { ForgotPasswordModal } from "../../../src/ts/components/modals/ForgotPasswordModal";
import { setCaptchaSiteKey } from "../../../src/ts/states/captcha";
import { showModal } from "../../../src/ts/states/modals";

async function requestReset(container: HTMLElement): Promise<void> {
  await waitFor(() =>
    expect(container.querySelectorAll("input[type=email]")).toHaveLength(1),
  );
  const [email] = container.querySelectorAll("input[type=email]");
  fireEvent.input(email as HTMLInputElement, {
    target: { value: "tester@example.com" },
  });
  const [form] = container.querySelectorAll("form");
  fireEvent.submit(form as HTMLFormElement);
}

describe("forgot password modal", () => {
  beforeEach(() => {
    // jsdom has no dialog methods
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.show = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    forgotPasswordEmail.mockResolvedValue({
      status: 200,
      body: { message: "ok" },
    });
  });

  afterEach(() => {
    setCaptchaSiteKey(undefined);
    vi.clearAllMocks();
  });

  it("sends without a captcha when the server checks none", async () => {
    setCaptchaSiteKey("");
    const { container } = render(() => <ForgotPasswordModal />);
    showModal("ForgotPassword");
    await requestReset(container);
    await waitFor(() =>
      expect(forgotPasswordEmail).toHaveBeenCalledWith({
        body: { email: "tester@example.com", captcha: "" },
      }),
    );
  });

  it("asks for the captcha once the server's key comes", async () => {
    // made before auth started: no key yet
    const { container } = render(() => <ForgotPasswordModal />);
    setCaptchaSiteKey("0xsite");
    showModal("ForgotPassword");
    await requestReset(container);
    await waitFor(() =>
      expect(notice).toHaveBeenCalledWith("Please fill in all fields"),
    );
    expect(forgotPasswordEmail).not.toHaveBeenCalled();
  });
});
