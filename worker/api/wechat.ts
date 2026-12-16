/**
 * WeChat website login (网站应用, QR code) as a Better Auth generic OAuth
 * provider. WeChat's OAuth is not standard: the app id goes as `appid`, the
 * token and user info endpoints are GETs with the secret in the query, and
 * there's no email.
 *
 * - the account id: `unionid` (one id across the developer's WeChat apps)
 *   when there is one, else `openid`
 * - the email: an internal placeholder (`PLACEHOLDER_EMAIL_DOMAIN`), which
 *   the API never sends to the client
 */
import type { GenericOAuthConfig } from "better-auth/plugins/generic-oauth";

import type { Env } from "./env";

export const WECHAT_PROVIDER_ID = "wechat";

/** `.invalid` is reserved (RFC 2606): no mail can ever be delivered. */
export const PLACEHOLDER_EMAIL_DOMAIN = "wechat.invalid";

export function isPlaceholderEmail(email: string | null | undefined): boolean {
  return email?.toLowerCase().endsWith(`@${PLACEHOLDER_EMAIL_DOMAIN}`) ?? false;
}

/** The same address for the same WeChat id: hex, so lowercasing (Better
 * Auth lowercases emails) can't merge two ids. */
export async function placeholderEmail(id: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(id),
  );
  const hex = [...new Uint8Array(digest).slice(0, 16)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `wx_${hex}@${PLACEHOLDER_EMAIL_DOMAIN}`;
}

type WechatError = { errcode?: number; errmsg?: string };

type WechatToken = WechatError & {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  openid?: string;
  scope?: string;
  unionid?: string;
};

type WechatUser = WechatError & {
  openid?: string;
  unionid?: string;
  nickname?: string;
  headimgurl?: string;
};

async function getJson<T extends WechatError>(url: URL): Promise<T> {
  const response = await fetch(url);
  // WeChat answers text/plain
  const body = JSON.parse(await response.text()) as T;
  if (body.errcode !== undefined && body.errcode !== 0) {
    throw new Error(`WeChat error ${body.errcode}: ${body.errmsg ?? ""}`);
  }
  return body;
}

export function wechatProvider(
  env: Required<Pick<Env, "WECHAT_APP_ID" | "WECHAT_APP_SECRET">>,
): GenericOAuthConfig {
  return {
    providerId: WECHAT_PROVIDER_ID,
    name: "微信",
    // appid first, as WeChat documents it (the standard parameters are
    // added after); the fragment is required
    authorizationUrl: `https://open.weixin.qq.com/connect/qrconnect?appid=${encodeURIComponent(env.WECHAT_APP_ID)}#wechat_redirect`,
    clientId: env.WECHAT_APP_ID,
    clientSecret: env.WECHAT_APP_SECRET,
    scopes: ["snsapi_login"],
    // WeChat rejects PKCE parameters
    pkce: false,
    getToken: async ({ code }) => {
      const url = new URL("https://api.weixin.qq.com/sns/oauth2/access_token");
      url.searchParams.set("appid", env.WECHAT_APP_ID);
      url.searchParams.set("secret", env.WECHAT_APP_SECRET);
      url.searchParams.set("code", code);
      url.searchParams.set("grant_type", "authorization_code");
      const token = await getJson<WechatToken>(url);
      return {
        tokenType: "Bearer",
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        accessTokenExpiresAt:
          token.expires_in === undefined
            ? undefined
            : new Date(Date.now() + token.expires_in * 1000),
        scopes: token.scope?.split(","),
        raw: token,
      };
    },
    getUserInfo: async (tokens) => {
      const token = tokens.raw as WechatToken | undefined;
      if (tokens.accessToken === undefined || token?.openid === undefined) {
        return null;
      }
      const url = new URL("https://api.weixin.qq.com/sns/userinfo");
      url.searchParams.set("access_token", tokens.accessToken);
      url.searchParams.set("openid", token.openid);
      url.searchParams.set("lang", "zh_CN");
      const user = await getJson<WechatUser>(url);
      const id = user.unionid ?? token.unionid ?? user.openid ?? token.openid;
      const nickname = user.nickname?.trim() ?? "";
      return {
        id,
        // none, or blank
        name: nickname === "" ? "微信用户" : nickname,
        image: user.headimgurl === "" ? undefined : user.headimgurl,
        email: await placeholderEmail(id),
        // nothing to verify: the address is never used
        emailVerified: true,
      };
    },
  };
}
