import { createSignal } from "solid-js";
import { envConfig } from "virtual:env-config";

/**
 * The Turnstile site key the server gave (GET /api/auth/captcha, read as
 * auth starts): "" when it checks no captcha, undefined until then or when
 * it couldn't say. The offline build never asks.
 */
const [serverSiteKey, setServerSiteKey] = createSignal<string | undefined>();
export { setServerSiteKey as setCaptchaSiteKey };

/** The site key captchas show with: the server's, else the one built in
 * (TURNSTILE_SITE_KEY); "" for no captcha. */
export function getCaptchaSiteKey(): string {
  return serverSiteKey() ?? envConfig.turnstileSiteKey;
}
