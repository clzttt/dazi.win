/**
 * Sign in with Apple's client secret: a JWT signed (ES256) with the Sign in
 * with Apple key, valid for at most 6 months. Signed here with Web Crypto,
 * so no secret needs renewing by hand.
 */
import type { Env } from "./env";

/** Apple's limit is 15777000 s (6 months); stay under it. */
const LIFETIME_SECONDS = 180 * 24 * 60 * 60;
/** sign a new one well before the old expires */
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

let cached: { key: string; secret: string; signedAt: number } | undefined;

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const base64UrlJson = (value: unknown): string =>
  base64Url(new TextEncoder().encode(JSON.stringify(value)));

/** The .p8 file's PKCS#8 key, however its newlines were stored. */
function pemToPkcs8(pem: string): Uint8Array {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  return Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
}

export async function signAppleClientSecret(
  env: Required<
    Pick<Env, "APPLE_CLIENT_ID" | "APPLE_TEAM_ID" | "APPLE_KEY_ID">
  > & { APPLE_PRIVATE_KEY: string },
  now = Date.now(),
): Promise<string> {
  const header = { alg: "ES256", kid: env.APPLE_KEY_ID, typ: "JWT" };
  const issuedAt = Math.floor(now / 1000);
  const payload = {
    iss: env.APPLE_TEAM_ID,
    iat: issuedAt,
    exp: issuedAt + LIFETIME_SECONDS,
    aud: "https://appleid.apple.com",
    sub: env.APPLE_CLIENT_ID,
  };
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(payload)}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8(env.APPLE_PRIVATE_KEY),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  // Web Crypto's ECDSA signature is r || s, the encoding JWS wants
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${base64Url(new Uint8Array(signature))}`;
}

/** The client secret for these keys, signed again once a day. */
export async function getAppleClientSecret(
  env: Parameters<typeof signAppleClientSecret>[0],
): Promise<string> {
  const key = [
    env.APPLE_CLIENT_ID,
    env.APPLE_TEAM_ID,
    env.APPLE_KEY_ID,
    env.APPLE_PRIVATE_KEY,
  ].join("|");
  const now = Date.now();
  if (cached?.key === key && now - cached.signedAt < RENEW_AFTER_MS) {
    return cached.secret;
  }
  const secret = await signAppleClientSecret(env, now);
  cached = { key, secret, signedAt: now };
  return secret;
}
