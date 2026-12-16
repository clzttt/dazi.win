/** Cloudflare Turnstile: checks a captcha token, when a secret is set. */
import { type Env, isTurnstileEnabled } from "./env";

/** True when the token passes, or captcha is off (no secret). */
export async function verifyCaptcha(
  env: Env,
  token: string | undefined,
  ip: string | null,
): Promise<boolean> {
  if (!isTurnstileEnabled(env)) return true;
  if (token === undefined || token === "") return false;
  const form = new FormData();
  form.set("secret", env.TURNSTILE_SECRET_KEY as string);
  form.set("response", token);
  if (ip !== null) form.set("remoteip", ip);
  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    { method: "POST", body: form },
  );
  if (!response.ok) return false;
  const result: { success?: boolean } = await response.json();
  return result.success === true;
}
