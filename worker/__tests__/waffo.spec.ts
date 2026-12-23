import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkoutLanguage } from "../api/billing/waffo";
import type { Env } from "../api/env";
import worker from "../index";
import { SITE, call, ctx, makeEnv, signUpWithProfile } from "./harness";

type Json = Record<string, unknown>;

const DAY = 24 * 60 * 60 * 1000;
const keys = (): { publicKey: string; privateKey: string } =>
  generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
const ours = keys();
const waffo = keys();

const waffoEnv = (overrides: Partial<Env> = {}): Env => ({
  ...makeEnv(),
  CREEM_API_KEY: "creem_test_key",
  CREEM_WEBHOOK_SECRET: "whsec",
  CREEM_PRODUCT_MONTHLY: "prod_month",
  CREEM_PRODUCT_YEARLY: "prod_year",
  CREEM_PRODUCT_LIFETIME: "prod_life",
  WAFFO_MODE: "live",
  WAFFO_MERCHANT_ID: "MER_1",
  WAFFO_STORE_ID: "STO_1",
  WAFFO_PRIVATE_KEY: ours.privateKey,
  WAFFO_PRODUCT_YEAR: "PROD_year",
  WAFFO_PRODUCT_LIFETIME: "PROD_life",
  WAFFO_WEBHOOK_PUBLIC_KEY: waffo.publicKey,
  ...overrides,
});

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

let count = 0;
const event = (eventType: string, data: Json, overrides: Json = {}): Json => ({
  id: `whk_${++count}`,
  timestamp: new Date().toISOString(),
  eventType,
  eventId: `PAY_${count}`,
  storeId: "STO_1",
  mode: "prod",
  data,
  ...overrides,
});

describe("waffo", () => {
  let env: Env;
  let alice: string;
  let aliceId: string;

  async function webhook(
    body: Json,
    options: { time?: number; key?: string; header?: string } = {},
  ): Promise<Response> {
    const raw = JSON.stringify(body);
    const time = options.time ?? Date.now();
    const signature = sign(
      "RSA-SHA256",
      bytes(`${time}.${raw}`),
      options.key ?? waffo.privateKey,
    ).toString("base64");
    return worker.fetch(
      new Request(`${SITE}/api/billing/webhook/waffo`, {
        method: "POST",
        body: raw,
        headers: {
          "X-Waffo-Signature": options.header ?? `t=${time},v1=${signature}`,
        },
      }),
      env,
      ctx,
    );
  }

  const paid = (
    plan: string,
    orderId: string,
    userId = aliceId,
    overrides: Json = {},
  ): Json =>
    event(
      "order.completed",
      { orderId, orderMetadata: { userId, plan } },
      overrides,
    );

  const checkout = async (body: Json, headers = {}): Promise<Response> =>
    call(env, "POST", "/api/billing/checkout", {
      body: JSON.stringify(body),
      headers: { Cookie: alice, ...headers },
    });

  async function user(): Promise<Json> {
    const response = await call(env, "GET", "/api/users", {
      headers: { Cookie: alice },
    });
    return (await response.json<Json>())["data"] as Json;
  }
  const membership = async (): Promise<Json> =>
    (await user())["membership"] as Json;
  const daysLeft = async (): Promise<number> =>
    Math.round(
      (((await membership())["currentPeriodEnd"] as number) - Date.now()) / DAY,
    );

  beforeEach(async () => {
    env = waffoEnv();
    alice = await signUpWithProfile(env, "a@example.com", "alice");
    aliceId = (await user())["uid"] as string;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const wallets = async (): Promise<unknown[]> => {
    const response = await call(env, "GET", "/api/billing/plans");
    const { plans } = await response.json<{ plans: Json[] }>();
    return plans.filter((it) => it["wallet"] === true).map((it) => it["id"]);
  };

  it("sells the year and lifetime, only when set up, never test mode on the site", async () => {
    expect(await wallets()).toEqual(["yearly", "lifetime"]);
    const base = env;
    for (const off of [
      { WAFFO_PRIVATE_KEY: undefined },
      { WAFFO_STORE_ID: "" },
      { WAFFO_MERCHANT_ID: undefined },
      { WAFFO_MODE: "test", BETTER_AUTH_URL: "https://dazi.win" },
      { WAFFO_MODE: undefined, BETTER_AUTH_URL: undefined },
    ]) {
      env = { ...base, ...off };
      expect(await wallets()).toEqual([]);
      expect((await webhook(paid("lifetime", "ORD_off"))).status).toBe(503);
    }
    env = { ...base, WAFFO_PRODUCT_YEAR: undefined };
    expect(await wallets()).toEqual(["lifetime"]);
  });

  it.each([
    ["PKCS#8", ours.privateKey],
    [
      "bare base64",
      ours.privateKey.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""),
    ],
    [
      "PKCS#1",
      createPrivateKey(ours.privateKey)
        .export({ type: "pkcs1", format: "pem" })
        .toString(),
    ],
  ])("starts a signed checkout, the key as %s", async (_, privateKey) => {
    env = { ...env, WAFFO_PRIVATE_KEY: privateKey };
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return Response.json({
          data: { checkoutUrl: "https://pay.waffo.ai/x" },
        });
      }),
    );
    const response = await checkout(
      { plan: "yearly", pay: "wallet" },
      { "Accept-Language": "zh-CN,zh;q=0.9" },
    );
    expect(await response.json()).toEqual({
      checkoutUrl: "https://pay.waffo.ai/x",
    });
    const { url, init } = calls[0] as (typeof calls)[number];
    const path = "/v1/actions/checkout/create-session";
    expect(url).toBe(`https://api.waffo.ai${path}`);
    const raw = init.body as string;
    expect(JSON.parse(raw)).toMatchObject({
      productId: "PROD_year",
      currency: "USD",
      buyerEmail: "a@example.com",
      includePaymentMethods: ["wechat", "alipay"],
      language: "zh-Hans",
      metadata: { userId: aliceId, plan: "yearly" },
    });
    const headers = new Headers(init.headers);
    const hash = createHash("sha256").update(raw).digest("base64");
    expect(
      verify(
        "RSA-SHA256",
        bytes(`POST\n${path}\n${headers.get("X-Timestamp")}\n${hash}`),
        createPublicKey(ours.publicKey),
        Uint8Array.from(atob(headers.get("X-Signature") ?? ""), (char) =>
          char.charCodeAt(0),
        ),
      ),
    ).toBe(true);
  });

  it("refuses the monthly plan, and answers 502 when Waffo fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await checkout({ plan: "monthly", pay: "wallet" })).status).toBe(
      422,
    );
    for (const answer of [
      new Response("no", { status: 500 }),
      Response.json({ data: { checkoutUrl: "javascript:alert(1)" } }),
    ]) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => answer),
      );
      expect((await checkout({ plan: "yearly", pay: "wallet" })).status).toBe(
        502,
      );
    }
  });

  it("refuses an unsigned, forged or old webhook, another store or mode", async () => {
    const body = paid("lifetime", "ORD_1");
    expect((await webhook(body, { header: "" })).status).toBe(401);
    expect((await webhook(body, { key: ours.privateKey })).status).toBe(401);
    expect(
      (await webhook(body, { time: Date.now() - 46 * 60_000 })).status,
    ).toBe(401);
    for (const other of [{ storeId: "STO_2" }, { mode: "test" }]) {
      expect((await webhook({ ...body, ...other })).status).toBe(400);
    }
    expect((await membership())["isPro"]).toBe(false);
  });

  it("gives a year of Pro that doesn't renew, once per payment", async () => {
    const body = paid("yearly", "ORD_1");
    expect((await webhook(body)).status).toBe(200);
    expect((await webhook(body)).status).toBe(200);
    // the same order by another delivery
    expect((await webhook(paid("yearly", "ORD_1"))).status).toBe(200);
    expect(await membership()).toMatchObject({
      plan: "yearly",
      isPro: true,
      oneTime: true,
      cancelAtPeriodEnd: true,
      hasBillingPortal: false,
    });
    expect(await daysLeft()).toBe(365);
  });

  it("adds a second year after the first, and lets lifetime follow", async () => {
    await webhook(paid("yearly", "ORD_1"));
    await webhook(paid("yearly", "ORD_2"));
    expect(await daysLeft()).toBe(730);
    await webhook(paid("lifetime", "ORD_3"));
    expect(await membership()).toMatchObject({ plan: "lifetime", isPro: true });
    expect((await membership())["currentPeriodEnd"]).toBeUndefined();
    expect((await checkout({ plan: "yearly", pay: "wallet" })).status).toBe(
      409,
    );
  });

  it("takes Pro back on a refund or chargeback, not on a complaint", async () => {
    await webhook(paid("lifetime", "ORD_1"));
    await webhook(event("dispute.opened", { orderId: "ORD_1" }));
    expect((await membership())["isPro"]).toBe(true);
    await webhook(event("refund.succeeded", { orderId: "ORD_1" }));
    expect((await membership())["isPro"]).toBe(false);
    // the purchase delivered again doesn't undo the refund
    await webhook(paid("lifetime", "ORD_1"));
    expect((await membership())["isPro"]).toBe(false);

    await webhook(paid("lifetime", "ORD_2"));
    await webhook(event("chargeback.filed", { orderId: "ORD_2" }));
    expect((await membership())["isPro"]).toBe(false);
  });

  it("asks for a refund that came before its purchase again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const refund = event("refund.succeeded", { orderId: "ORD_1" });
    expect((await webhook(refund)).status).toBe(503);
    await webhook(paid("lifetime", "ORD_1"));
    expect((await webhook(refund)).status).toBe(200);
    expect((await membership())["isPro"]).toBe(false);
  });

  it("gives nothing for an unknown buyer or plan", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect((await webhook(paid("lifetime", "ORD_1", "nobody"))).status).toBe(
      200,
    );
    expect((await webhook(paid("monthly", "ORD_2"))).status).toBe(200);
    expect((await membership())["isPro"]).toBe(false);
  });

  it("picks the checkout's language", () => {
    expect(checkoutLanguage(undefined)).toBe("zh-Hans");
    expect(checkoutLanguage("zh-CN,en;q=0.8")).toBe("zh-Hans");
    expect(checkoutLanguage("zh-TW")).toBe("zh-Hant-TW");
    expect(checkoutLanguage("zh-Hant-HK")).toBe("zh-Hant-HK");
    expect(checkoutLanguage("en-US")).toBe("en");
  });
});
