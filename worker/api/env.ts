/** The worker's bindings and variables (wrangler.jsonc, .dev.vars.example). */
export type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APPLE_CLIENT_ID?: string;
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  APPLE_PRIVATE_KEY?: string;
  WECHAT_APP_ID?: string;
  WECHAT_APP_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** `creem_test_…`: Creem's test mode (test-api.creem.io) */
  CREEM_API_KEY?: string;
  CREEM_WEBHOOK_SECRET?: string;
  /** the Creem product of each plan: a plan is sold only when it's set */
  CREEM_PRODUCT_MONTHLY?: string;
  CREEM_PRODUCT_YEARLY?: string;
  CREEM_PRODUCT_LIFETIME?: string;
  /** Waffo (WeChat Pay, Alipay): "live", else test mode, which stays off on
   * dazi.win */
  WAFFO_MODE?: string;
  WAFFO_MERCHANT_ID?: string;
  WAFFO_STORE_ID?: string;
  /** our API key, of the same mode */
  WAFFO_PRIVATE_KEY?: string;
  /** a year paid once, and lifetime: each sold only when it's set */
  WAFFO_PRODUCT_YEAR?: string;
  WAFFO_PRODUCT_LIFETIME?: string;
  /** tests only: Waffo's own keys are in waffo.ts */
  WAFFO_WEBHOOK_PUBLIC_KEY?: string;
};

/** A sign-in method, as the client knows it (`AuthMethodInfo.id`). */
export type AuthMethodId = "password" | "google" | "apple" | "wechat";

export function isSet(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

/** The site's origin, without a trailing slash. */
export function getSiteUrl(env: Env): string {
  return (env.BETTER_AUTH_URL ?? "https://dazi.win").replace(/\/+$/, "");
}

export const isGoogleEnabled = (env: Env): boolean =>
  isSet(env.GOOGLE_CLIENT_ID) && isSet(env.GOOGLE_CLIENT_SECRET);

export const isAppleEnabled = (env: Env): boolean =>
  isSet(env.APPLE_CLIENT_ID) &&
  isSet(env.APPLE_TEAM_ID) &&
  isSet(env.APPLE_KEY_ID) &&
  isSet(env.APPLE_PRIVATE_KEY);

export const isWechatEnabled = (env: Env): boolean =>
  isSet(env.WECHAT_APP_ID) && isSet(env.WECHAT_APP_SECRET);

/** Captcha (Turnstile) on sign up and password reset: on when the secret is
 * set. The site key (wrangler.jsonc vars) must be too, or the page couldn't
 * show the captcha the server asks for. */
export const isTurnstileEnabled = (env: Env): boolean =>
  isSet(env.TURNSTILE_SECRET_KEY) && isSet(env.TURNSTILE_SITE_KEY);

/** The site key the page shows captchas with: "" when captcha is off. */
export const getCaptchaSiteKey = (env: Env): string =>
  isTurnstileEnabled(env) ? (env.TURNSTILE_SITE_KEY as string) : "";

/** The sign-in methods this deployment offers: a third party only when all
 * of its keys are set. */
export function getEnabledMethods(env: Env): AuthMethodId[] {
  const methods: AuthMethodId[] = ["password"];
  if (isGoogleEnabled(env)) methods.push("google");
  if (isAppleEnabled(env)) methods.push("apple");
  if (isWechatEnabled(env)) methods.push("wechat");
  return methods;
}
