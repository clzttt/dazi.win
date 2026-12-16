import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isPlaceholderEmail,
  placeholderEmail,
  wechatProvider,
} from "../api/wechat";

const provider = wechatProvider({
  WECHAT_APP_ID: "wxappid",
  WECHAT_APP_SECRET: "secret",
});

/** WeChat's answers, by endpoint path; the URLs it got. */
function mockWechat(answers: Record<string, unknown>): string[] {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL) => {
      urls.push(url.toString());
      // WeChat answers JSON as text/plain
      return new Response(JSON.stringify(answers[url.pathname]), {
        headers: { "Content-Type": "text/plain" },
      });
    }),
  );
  return urls;
}

describe("wechat", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts at the QR code page, appid first", () => {
    expect(provider.authorizationUrl).toBe(
      "https://open.weixin.qq.com/connect/qrconnect?appid=wxappid#wechat_redirect",
    );
    expect(provider.scopes).toEqual(["snsapi_login"]);
    expect(provider.pkce).toBe(false);
  });

  it("identifies the user by unionid, with a placeholder email", async () => {
    const urls = mockWechat({
      "/sns/oauth2/access_token": {
        access_token: "at",
        expires_in: 7200,
        refresh_token: "rt",
        openid: "openid1",
        scope: "snsapi_login",
        unionid: "union1",
      },
      "/sns/userinfo": {
        openid: "openid1",
        unionid: "union1",
        nickname: "小明",
        headimgurl: "https://wx.qlogo.cn/a.png",
      },
    });
    const tokens = await provider.getToken?.({ code: "c", redirectURI: "r" });
    expect(tokens?.accessToken).toBe("at");
    expect(urls[0]).toContain("appid=wxappid");
    expect(urls[0]).toContain("secret=secret");
    expect(urls[0]).toContain("code=c");

    const user = await provider.getUserInfo?.(tokens ?? {});
    expect(user).toEqual({
      id: "union1",
      name: "小明",
      image: "https://wx.qlogo.cn/a.png",
      email: await placeholderEmail("union1"),
      emailVerified: true,
    });
    expect(urls[1]).toContain("access_token=at");
    expect(urls[1]).toContain("openid=openid1");
  });

  it("falls back to openid without a unionid", async () => {
    mockWechat({
      "/sns/oauth2/access_token": { access_token: "at", openid: "openid2" },
      "/sns/userinfo": { openid: "openid2", nickname: "" },
    });
    const tokens = await provider.getToken?.({ code: "c", redirectURI: "r" });
    const user = await provider.getUserInfo?.(tokens ?? {});
    expect(user?.id).toBe("openid2");
    // an empty nickname
    expect(user?.name).toBe("微信用户");
  });

  it("names a user with a blank or missing nickname 微信用户", async () => {
    for (const nickname of ["   ", undefined]) {
      mockWechat({
        "/sns/oauth2/access_token": { access_token: "at", openid: "o" },
        "/sns/userinfo": { openid: "o", nickname },
      });
      const tokens = await provider.getToken?.({ code: "c", redirectURI: "r" });
      expect((await provider.getUserInfo?.(tokens ?? {}))?.name).toBe(
        "微信用户",
      );
    }
    mockWechat({
      "/sns/oauth2/access_token": { access_token: "at", openid: "o" },
      "/sns/userinfo": { openid: "o", nickname: " 小红 " },
    });
    const tokens = await provider.getToken?.({ code: "c", redirectURI: "r" });
    expect((await provider.getUserInfo?.(tokens ?? {}))?.name).toBe("小红");
  });

  it("fails on a WeChat error", async () => {
    mockWechat({
      "/sns/oauth2/access_token": { errcode: 40029, errmsg: "invalid code" },
    });
    await expect(
      provider.getToken?.({ code: "bad", redirectURI: "r" }),
    ).rejects.toThrow("WeChat error 40029");
  });

  it("makes one hex placeholder email per id, never a real address", async () => {
    const email = await placeholderEmail("oAbC-123");
    expect(email).toMatch(/^wx_[0-9a-f]{32}@wechat\.invalid$/);
    expect(await placeholderEmail("oAbC-123")).toBe(email);
    expect(await placeholderEmail("oabc-123")).not.toBe(email);
    expect(isPlaceholderEmail(email.toUpperCase())).toBe(true);
    expect(isPlaceholderEmail("a@b.c")).toBe(false);
    expect(isPlaceholderEmail(null)).toBe(false);
  });
});
