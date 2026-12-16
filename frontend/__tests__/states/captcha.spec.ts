import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("virtual:env-config", () => ({
  envConfig: { turnstileSiteKey: "built-in" },
}));

import { isCaptchaEnabled } from "../../src/ts/components/common/form/Captcha";
import {
  getCaptchaSiteKey,
  setCaptchaSiteKey,
} from "../../src/ts/states/captcha";

describe("captcha site key", () => {
  afterEach(() => {
    setCaptchaSiteKey(undefined);
  });

  it("uses the built in key until the server gives one", () => {
    expect(getCaptchaSiteKey()).toBe("built-in");
    expect(isCaptchaEnabled()).toBe(true);
  });

  it("prefers the server's key", () => {
    setCaptchaSiteKey("from-server");
    expect(getCaptchaSiteKey()).toBe("from-server");
    expect(isCaptchaEnabled()).toBe(true);
  });

  it("turns captcha off when the server checks none", () => {
    setCaptchaSiteKey("");
    expect(getCaptchaSiteKey()).toBe("");
    expect(isCaptchaEnabled()).toBe(false);
  });
});
