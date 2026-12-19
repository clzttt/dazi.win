import { describe, expect, it } from "vitest";

import { applyUiLanguage, resolveUiLanguage, t, tr } from "../../src/ts/i18n";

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

describe("interface language", () => {
  it("defaults to Chinese and follows ?lang= over the saved choice", () => {
    expect(resolveUiLanguage("", null)).toBe("zh");
    expect(resolveUiLanguage("", "en")).toBe("en");
    expect(resolveUiLanguage("?lang=en", "zh")).toBe("en");
    expect(resolveUiLanguage("?lang=zh", "en")).toBe("zh");
    expect(resolveUiLanguage("?lang=fr", null)).toBe("zh");
  });

  it("keeps the original English text and picks tr()'s English", () => {
    applyUiLanguage("en");
    try {
      expect(t("Account created")).toBe("Account created");
      expect(tr("会员", "membership")).toBe("membership");
    } finally {
      applyUiLanguage("zh");
    }
    expect(tr("会员", "membership")).toBe("会员");
  });
});
