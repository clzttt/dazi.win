import { describe, expect, it } from "vitest";

import { signAppleClientSecret } from "../api/apple";

const fromBase64Url = (text: string): Uint8Array =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) =>
    char.charCodeAt(0),
  );

const decode = (part: string): unknown =>
  JSON.parse(new TextDecoder().decode(fromBase64Url(part)));

async function keyPair(): Promise<{ pem: string; publicKey: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(
    (await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer,
  );
  const body = btoa(String.fromCharCode(...pkcs8));
  // as pasted into an env var: newlines written as \n
  const pem = `-----BEGIN PRIVATE KEY-----\\n${body}\\n-----END PRIVATE KEY-----`;
  return { pem, publicKey: pair.publicKey };
}

describe("signAppleClientSecret", () => {
  it("signs an ES256 JWT Apple accepts", async () => {
    const { pem, publicKey } = await keyPair();
    const now = Date.UTC(2026, 0, 1);
    const jwt = await signAppleClientSecret(
      {
        APPLE_CLIENT_ID: "win.dazi.signin",
        APPLE_TEAM_ID: "TEAM123456",
        APPLE_KEY_ID: "KEY1234567",
        APPLE_PRIVATE_KEY: pem,
      },
      now,
    );
    const [header, payload, signature] = jwt.split(".") as [
      string,
      string,
      string,
    ];

    expect(decode(header)).toEqual({
      alg: "ES256",
      kid: "KEY1234567",
      typ: "JWT",
    });
    const iat = now / 1000;
    expect(decode(payload)).toEqual({
      iss: "TEAM123456",
      iat,
      exp: iat + 180 * 24 * 60 * 60,
      aud: "https://appleid.apple.com",
      sub: "win.dazi.signin",
    });
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      fromBase64Url(signature),
      new TextEncoder().encode(`${header}.${payload}`),
    );
    expect(valid).toBe(true);
  });
});
