/**
 * Waffo Pancake (waffo.ai), the merchant of record selling Pro by WeChat Pay
 * and Alipay, beside Creem's cards. Neither wallet renews on its own, so
 * both plans are one payment: a year (365 days, WALLET_YEAR_DAYS) or
 * lifetime.
 *
 * Requests are signed with our RSA key; a webhook's `X-Waffo-Signature`
 * (`t=<ms>,v1=<base64>`) is Waffo's RSA-SHA256 over `<t>.<raw body>`.
 */
import { ApiError } from "../common";
import { type Env, getSiteUrl, isSet } from "../env";
import type { PlanId } from "./plans";
import type {
  BillingEvent,
  BillingProvider,
  SubscriptionChange,
} from "./types";

const API = "https://api.waffo.ai";
const UNAVAILABLE = "支付服务暂时不可用，请稍后再试";
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

export const WALLET_YEAR_DAYS = 365;

/** A retried delivery keeps its first signature, up to half an hour old. */
const SIGNATURE_MAX_AGE_MS = 45 * 60 * 1000;

/** Waffo's webhook keys, one per mode, the same for every store
 * (Dashboard > Settings > Webhooks; also in @waffo/pancake-ts). */
const WEBHOOK_KEYS = {
  test: `MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxnmRY6yMMA3lVqmAU6ZG
b1sjL/+r/z6E+ZjkXaDAKiqOhk9rpazni0bNsGXwmftTPk9jy2wn+j6JHODD/WH/
SCnSfvKkLIjy4Hk7BuCgB174C0ydan7J+KgXLkOwgCAxxB68t2tezldwo74ZpXgn
F49opzMvQ9prEwIAWOE+kV9iK6gx/AckSMtHIHpUesoPDkldpmFHlB2qpf1vsFTZ
5kD6DmGl+2GIVK01aChy2lk8pLv0yUMu18v44sLkO5M44TkGPJD9qG09wrvVG2wp
OTVCn1n5pP8P+HRLcgzbUB3OlZVfdFurn6EZwtyL4ZD9kdkQ4EZE/9inKcp3c1h4
xwIDAQAB`,
  prod: `MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz+xApdTIb4ua+DgZKQ54
iBsD82ybyhGCLRETONW4Jgbb3A8DUM1LqBk6r/CmTOCHqLalTQHNigvP3R5zkDNX
iRJz6gA4MJ/+8K0+mnEE2RISQzN+Qu65TNd6svb+INm/kMaftY4uIXr6y6kchtTJ
dwnQhcKdAL2v7h7IFnkVelQsKxDdb2PqX8xX/qwd01iXvMcpCCaXovUwZsxH2QN5
ZKBTseJivbhUeyJCco4fdUyxOMHe2ybCVhyvim2uxAl1nkvL5L8RCWMCAV55LLo0
9OhmLahz/DYNu13YLVP6dvIT09ZFBYU6Owj1NxdinTynlJCFS9VYwBgmftosSE1U
dwIDAQAB`,
};

/** The plans sold by wallet. */
export type WalletPlanId = Extract<PlanId, "yearly" | "lifetime">;

/** The mode, as webhooks name it. */
const modeOf = (env: Env): "prod" | "test" =>
  env.WAFFO_MODE === "live" ? "prod" : "test";

/** Each plan's Waffo product, once WeChat Pay and Alipay are set up. Test
 * mode never runs on the site itself: its payments are free, and would hand
 * out real Pro. */
export function getWalletProducts(
  env: Env,
): Partial<Record<WalletPlanId, string>> {
  if (
    !isSet(env.WAFFO_MERCHANT_ID) ||
    !isSet(env.WAFFO_STORE_ID) ||
    !isSet(env.WAFFO_PRIVATE_KEY) ||
    (modeOf(env) === "test" && getSiteUrl(env) === "https://dazi.win")
  ) {
    return {};
  }
  return {
    ...(isSet(env.WAFFO_PRODUCT_YEAR)
      ? { yearly: env.WAFFO_PRODUCT_YEAR.trim() }
      : {}),
    ...(isSet(env.WAFFO_PRODUCT_LIFETIME)
      ? { lifetime: env.WAFFO_PRODUCT_LIFETIME.trim() }
      : {}),
  };
}

export const isWaffoEnabled = (env: Env): boolean =>
  Object.keys(getWalletProducts(env)).length > 0;

/** The checkout page's language, from the browser's first choice (the buyer
 * can switch it there). */
export function checkoutLanguage(acceptLanguage: string | undefined): string {
  const first = (acceptLanguage ?? "").split(/[,;]/)[0]?.trim().toLowerCase();
  if (first === undefined || first === "") return "zh-Hans";
  if (!first.startsWith("zh")) return "en";
  if (/hk|mo/.test(first)) return "zh-Hant-HK";
  return /tw|hant/.test(first) ? "zh-Hant-TW" : "zh-Hans";
}

const encoder = new TextEncoder();

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

const toBase64 = (buffer: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)));

/** A key's bytes: PEM (newlines may be written as \n) or its bare base64. */
const keyBytes = (key: string): Uint8Array<ArrayBuffer> =>
  fromBase64(
    key
      .replace(/\\n/g, "\n")
      .replace(/-----[^-]+-----/g, "")
      .replace(/\s+/g, ""),
  );

/** Our key as Web Crypto reads it: a "BEGIN RSA PRIVATE KEY" (PKCS#1) is
 * wrapped as PKCS#8. */
function privateKeyBytes(key: string): Uint8Array<ArrayBuffer> {
  const der = keyBytes(key);
  if (!key.includes("BEGIN RSA")) return der;
  const length = (n: number): number[] =>
    n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  const rsa = [0x30, 13, 6, 9, 0x2a, 0x86, 0x48, 0x86, 0xf7, 13, 1, 1, 1, 5, 0];
  const body = [2, 1, 0, ...rsa, 4, ...length(der.length), ...der];
  return new Uint8Array([0x30, ...length(body.length), ...body]);
}

type Json = Record<string, unknown>;

const obj = (value: unknown): Json | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Json)
    : undefined;

const str = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

export function createWaffo(env: Env, language = "zh-Hans"): BillingProvider {
  async function sign(message: string): Promise<string> {
    const key = await crypto.subtle.importKey(
      "pkcs8",
      privateKeyBytes(env.WAFFO_PRIVATE_KEY ?? ""),
      RSA,
      false,
      ["sign"],
    );
    return toBase64(
      await crypto.subtle.sign(RSA.name, key, encoder.encode(message)),
    );
  }

  return {
    id: "waffo",

    async createCheckout(request) {
      const path = "/v1/actions/checkout/create-session";
      const body = JSON.stringify({
        productId: request.productId,
        currency: "USD",
        // longer addresses are refused: the buyer types one then
        ...(request.email === undefined || request.email.length > 64
          ? {}
          : { buyerEmail: request.email }),
        includePaymentMethods: ["wechat", "alipay"],
        language,
        successUrl: request.successUrl,
        orderMerchantExternalId: crypto.randomUUID(),
        metadata: request.metadata,
      });
      try {
        const timestamp = String(Math.floor(Date.now() / 1000));
        const hash = toBase64(
          await crypto.subtle.digest("SHA-256", encoder.encode(body)),
        );
        const response = await fetch(`${API}${path}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Merchant-Id": (env.WAFFO_MERCHANT_ID ?? "").trim(),
            "X-Timestamp": timestamp,
            "X-Signature": await sign(`POST\n${path}\n${timestamp}\n${hash}`),
          },
          body,
        });
        const text = await response.text();
        const url = response.ok
          ? str(obj(obj(JSON.parse(text))?.["data"])?.["checkoutUrl"])
          : undefined;
        // https only, so it can't be anything but a page to go to
        if (url?.startsWith("https://") === true) return url;
        console.error(
          `[waffo] checkout: ${response.status} ${text.slice(0, 500)}`,
        );
      } catch (error) {
        console.error("[waffo] checkout failed", error);
      }
      throw new ApiError(502, UNAVAILABLE);
    },

    async createPortalLink() {
      // one payment, nothing to manage
      throw new ApiError(404, "还没有账单记录");
    },

    async verifyWebhook(rawBody, headers) {
      return verifyWaffoSignature(
        isSet(env.WAFFO_WEBHOOK_PUBLIC_KEY)
          ? env.WAFFO_WEBHOOK_PUBLIC_KEY
          : WEBHOOK_KEYS[modeOf(env)],
        rawBody,
        headers.get("x-waffo-signature"),
      );
    },

    parseWebhook(body) {
      const event = obj(body);
      // this store, and the mode this deployment runs in
      if (
        event?.["storeId"] !== env.WAFFO_STORE_ID?.trim() ||
        event?.["mode"] !== modeOf(env)
      ) {
        return undefined;
      }
      return parseWaffoEvent(event);
    },
  };
}

export async function verifyWaffoSignature(
  publicKey: string,
  rawBody: string,
  header: string | null,
): Promise<boolean> {
  const parts = new Map(
    (header ?? "").split(",").map((part) => {
      const at = part.indexOf("=");
      return [part.slice(0, at).trim(), part.slice(at + 1).trim()] as const;
    }),
  );
  const time = parts.get("t");
  const signature = parts.get("v1");
  if (time === undefined || signature === undefined) return false;
  const age = Math.abs(Date.now() - Number(time));
  if (Number.isNaN(age) || age > SIGNATURE_MAX_AGE_MS) return false;
  try {
    const key = await crypto.subtle.importKey(
      "spki",
      keyBytes(publicKey),
      RSA,
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      RSA.name,
      key,
      fromBase64(signature),
      encoder.encode(`${time}.${rawBody}`),
    );
  } catch {
    // not base64
    return false;
  }
}

/** A purchase by our checkout: its metadata, which only a session made with
 * our key can carry, says who bought what (the payload names no product). */
function purchase(orderId: string, data: Json): SubscriptionChange | undefined {
  const metadata = obj(data["orderMetadata"]) ?? {};
  const plan = metadata["plan"];
  if (plan !== "yearly" && plan !== "lifetime") return undefined;
  return {
    kind: "purchase",
    providerSubId: orderId,
    userId: str(metadata["userId"]),
    plan,
    days: plan === "yearly" ? WALLET_YEAR_DAYS : undefined,
  };
}

/** A verified webhook body as a `BillingEvent`; undefined if it isn't an
 * event. Waffo's `dispute.*` is a customer's complaint, which changes
 * nothing; the bank taking the money back is `chargeback.filed`. */
export function parseWaffoEvent(event: Json): BillingEvent | undefined {
  const eventId = str(event["eventId"]);
  const type = str(event["eventType"]);
  if (eventId === undefined || type === undefined) return undefined;
  const data = obj(event["data"]) ?? {};
  const orderId = str(data["orderId"]);
  const createdAt = Date.parse(str(event["timestamp"]) ?? "");

  let change: SubscriptionChange | undefined;
  if (orderId !== undefined) {
    if (type === "order.completed") {
      change = purchase(orderId, data);
    } else if (type === "refund.succeeded" || type === "chargeback.filed") {
      change = {
        kind: "revoke",
        providerSubIds: [orderId],
        status: "refunded",
      };
    }
  }
  return {
    // one id can come with several event types
    id: `waffo:${type}:${eventId}`,
    type,
    createdAt: Number.isNaN(createdAt) ? Date.now() : createdAt,
    change,
  };
}
