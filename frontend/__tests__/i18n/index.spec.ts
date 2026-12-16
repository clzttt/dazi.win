import { describe, expect, it } from "vitest";

import { t } from "../../src/ts/i18n";

describe("t", () => {
  it("translates a known prefix and keeps the reason after it", () => {
    expect(t("Failed to sign in: 邮箱或密码错误")).toBe(
      "登录失败：邮箱或密码错误",
    );
  });

  it("leaves text with an unknown prefix alone", () => {
    expect(t("Something odd: details")).toBe("Something odd: details");
  });

  it("still translates exact matches first", () => {
    expect(t("Account created")).toBe("账号创建成功");
  });
});
