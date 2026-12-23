import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { creemSignature } from "../api/billing/creem";
import type { Env } from "../api/env";
import worker from "../index";
import {
  SITE,
  call,
  completedEvent,
  ctx,
  makeEnv,
  signUp,
  signUpWithProfile,
} from "./harness";

type Json = Record<string, unknown>;

const SECRET = "whsec_test_secret";
const DAY = 24 * 60 * 60 * 1000;

function billingEnv(overrides: Partial<Env> = {}): Env {
  return {
    ...makeEnv(),
    CREEM_API_KEY: "creem_test_key",
    CREEM_WEBHOOK_SECRET: SECRET,
    CREEM_PRODUCT_MONTHLY: "prod_month",
    CREEM_PRODUCT_YEARLY: "prod_year",
    CREEM_PRODUCT_LIFETIME: "prod_life",
    ...overrides,
  };
}

/** Creem's server posting an event: no Origin, signed unless told not to. */
async function webhook(
  env: Env,
  event: unknown,
  options: { signature?: string | null; headers?: Record<string, string> } = {},
): Promise<Response> {
  const body = typeof event === "string" ? event : JSON.stringify(event);
  const signature =
    options.signature === undefined
      ? await creemSignature(SECRET, body)
      : options.signature;
  return worker.fetch(
    new Request(`${SITE}/api/billing/webhook/creem`, {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/json",
        ...(signature === null ? {} : { "creem-signature": signature }),
        ...options.headers,
      },
    }),
    env,
    ctx,
  );
}

let eventCount = 0;
/** A Creem event envelope; `createdAt` defaults to later than the last. */
function event(eventType: string, object: Json, createdAt?: number): Json {
  eventCount++;
  return {
    id: `evt_${eventCount}`,
    eventType,
    created_at: createdAt ?? Date.now() + eventCount,
    object,
  };
}

const iso = (ms: number): string => new Date(ms).toISOString();

/** A subscription as Creem's subscription.* events carry it. */
function subscription(overrides: Json = {}): Json {
  return {
    id: "sub_1",
    object: "subscription",
    product: { id: "prod_month", object: "product" },
    customer: { id: "cust_1", object: "customer", email: "a@example.com" },
    status: "active",
    current_period_start_date: iso(Date.now()),
    current_period_end_date: iso(Date.now() + 30 * DAY),
    canceled_at: null,
    ...overrides,
  };
}

/** checkout.completed for a plan our checkout started for `userId`. */
function checkoutCompleted(
  userId: string,
  plan: "monthly" | "yearly" | "lifetime",
  overrides: Json = {},
): Json {
  const product = {
    monthly: "prod_month",
    yearly: "prod_year",
    lifetime: "prod_life",
  }[plan];
  const end = Date.now() + (plan === "yearly" ? 365 : 30) * DAY;
  return event("checkout.completed", {
    id: `ch_${plan}`,
    object: "checkout",
    order: {
      object: "order",
      id: `ord_${plan}`,
      customer: "cust_1",
      product,
      type: plan === "lifetime" ? "one_time" : "recurring",
      status: "paid",
    },
    product: { id: product, object: "product" },
    customer: { id: "cust_1", object: "customer", email: "a@example.com" },
    ...(plan === "lifetime"
      ? {}
      : {
          subscription: {
            id: `sub_${plan}`,
            object: "subscription",
            product,
            customer: "cust_1",
            status: "active",
            current_period_end_date: iso(end),
            canceled_at: null,
          },
        }),
    status: "completed",
    metadata: { userId, plan },
    ...overrides,
  });
}

describe("billing", () => {
  let env: Env;
  let alice: string;
  let aliceId: string;

  const send = async (
    as: string | undefined,
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Response> =>
    call(env, method, path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(as === undefined ? {} : { Cookie: as }), ...headers },
    });

  async function userOf(as: string): Promise<Json> {
    const response = await send(as, "GET", "/api/users");
    expect(response.status).toBe(200);
    return (await response.json<Json>())["data"] as Json;
  }

  const membershipOf = async (as: string): Promise<Json> =>
    (await userOf(as))["membership"] as Json;

  async function received(response: Response): Promise<Json> {
    expect(response.status).toBe(200);
    return response.json<Json>();
  }

  const rows = async (query: string): Promise<Json[]> =>
    (await env.DB.prepare(query).all<Json>()).results;

  /** Creem's API, as the worker calls it: the requests, and an answer. */
  function stubCreem(answer: (url: string, body: Json) => Response): {
    calls: { url: string; headers: Headers; body: Json }[];
  } {
    const calls: { url: string; headers: Headers; body: Json }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init: RequestInit) => {
        const body = JSON.parse(init.body as string) as Json;
        calls.push({ url: input, headers: new Headers(init.headers), body });
        return answer(input, body);
      }),
    );
    return { calls };
  }

  beforeEach(async () => {
    env = billingEnv();
    alice = await signUpWithProfile(env, "a@example.com", "alice");
    aliceId = (await userOf(alice))["uid"] as string;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("switched off", () => {
    it("is off without the API key, the webhook secret or a product", async () => {
      for (const off of [
        { CREEM_API_KEY: undefined },
        { CREEM_WEBHOOK_SECRET: undefined },
        {
          CREEM_PRODUCT_MONTHLY: "",
          CREEM_PRODUCT_YEARLY: undefined,
          CREEM_PRODUCT_LIFETIME: " ",
        },
      ]) {
        env = { ...env, ...billingEnv(off), DB: env.DB };
        expect(
          await received(await send(undefined, "GET", "/api/billing/plans")),
        ).toEqual({
          enabled: false,
          plans: [],
        });
        const config = await received(
          await send(undefined, "GET", "/api/configuration"),
        );
        expect(config).toMatchObject({
          data: { users: { premium: { enabled: false } } },
        });
        const checkout = await send(alice, "POST", "/api/billing/checkout", {
          plan: "monthly",
        });
        expect(checkout.status).toBe(503);
        expect(await checkout.json()).toEqual({ message: "会员功能尚未开放" });
      }
    });

    it("answers webhooks 503 without the secret, portals without the key", async () => {
      env = { ...billingEnv({ CREEM_WEBHOOK_SECRET: undefined }), DB: env.DB };
      expect(
        (await webhook(env, checkoutCompleted(aliceId, "monthly"))).status,
      ).toBe(503);
      env = { ...billingEnv({ CREEM_API_KEY: undefined }), DB: env.DB };
      expect((await send(alice, "POST", "/api/billing/portal")).status).toBe(
        503,
      );
      expect(await rows("select * from subscriptions")).toEqual([]);
    });
  });

  describe("GET /api/billing/plans", () => {
    it("lists the plans with a product, prices only", async () => {
      env = { ...billingEnv({ CREEM_PRODUCT_YEARLY: undefined }), DB: env.DB };
      const response = await send(undefined, "GET", "/api/billing/plans");
      const text = await response.text();
      expect(JSON.parse(text)).toEqual({
        enabled: true,
        plans: [
          {
            id: "monthly",
            price: "$2.99",
            interval: "month",
            recommended: false,
            wallet: false,
          },
          {
            id: "lifetime",
            price: "$39.99",
            interval: "once",
            recommended: true,
            wallet: false,
          },
        ],
      });
      // no product ids, keys or secrets
      expect(text).not.toMatch(/prod_|creem_test_key|whsec/);
      expect(
        await received(await send(undefined, "GET", "/api/configuration")),
      ).toMatchObject({ data: { users: { premium: { enabled: true } } } });
    });

    it("sells the live prices, lifetime recommended", async () => {
      const { plans } = await received(
        await send(undefined, "GET", "/api/billing/plans"),
      );
      expect(
        (plans as Json[]).map((it) => [
          it["id"],
          it["price"],
          it["recommended"],
        ]),
      ).toEqual([
        ["monthly", "$2.99", false],
        ["yearly", "$24.99", false],
        ["lifetime", "$39.99", true],
      ]);
    });
  });

  describe("webhook signature", () => {
    it("refuses a missing, wrong or foreign signature", async () => {
      const body = JSON.stringify(checkoutCompleted(aliceId, "monthly"));
      for (const signature of [
        null,
        "",
        "not hex",
        "00".repeat(32),
        await creemSignature("another_secret", body),
        await creemSignature(SECRET, `${body} `),
      ]) {
        const response = await webhook(env, body, { signature });
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ message: "签名无效" });
      }
      expect(await rows("select * from billing_events")).toEqual([]);
      expect((await membershipOf(alice))["isPro"]).toBe(false);
    });

    it("checks the bytes as sent, not re-serialized JSON", async () => {
      // spacing and key order JSON.stringify wouldn't reproduce
      const body = `{ "object": ${JSON.stringify(
        checkoutCompleted(aliceId, "monthly")["object"],
      )},  "eventType":"checkout.completed", "id":"evt_raw", "created_at": ${Date.now()} }`;
      expect(await received(await webhook(env, body))).toEqual({
        received: true,
      });
      expect((await membershipOf(alice))["isPro"]).toBe(true);
    });

    it("needs no Origin: Creem's server sends it, not the site", async () => {
      expect(
        await received(
          await webhook(env, checkoutCompleted(aliceId, "monthly"), {
            headers: {
              Origin: "https://creem.io",
              "Sec-Fetch-Site": "cross-site",
            },
          }),
        ),
      ).toEqual({ received: true });
    });
  });

  describe("webhook events", () => {
    it("handles an event id once", async () => {
      const completed = checkoutCompleted(aliceId, "monthly");
      expect(await received(await webhook(env, completed))).toEqual({
        received: true,
      });
      // refunded since: a redelivered checkout mustn't grant Pro again
      await received(
        await webhook(
          env,
          event("refund.created", {
            object: "refund",
            transaction: { subscription: "sub_monthly", order: "ord_monthly" },
          }),
        ),
      );
      expect(await received(await webhook(env, completed))).toEqual({
        received: true,
        duplicate: true,
      });
      expect(await rows("select event_id from billing_events")).toHaveLength(2);
      expect(await rows("select status from subscriptions")).toEqual([
        { status: "refunded" },
      ]);
    });

    it("grants Pro for a monthly or yearly checkout", async () => {
      const bob = await signUpWithProfile(env, "b@example.com", "bob");
      const bobId = (await userOf(bob))["uid"] as string;
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      await received(await webhook(env, checkoutCompleted(bobId, "yearly")));

      const alicePro = await membershipOf(alice);
      expect(alicePro).toMatchObject({
        plan: "monthly",
        status: "active",
        isPro: true,
        cancelAtPeriodEnd: false,
      });
      expect(alicePro["currentPeriodEnd"]).toBeGreaterThan(
        Date.now() + 29 * DAY,
      );
      expect(await membershipOf(bob)).toMatchObject({
        plan: "yearly",
        isPro: true,
      });
      expect((await membershipOf(bob))["currentPeriodEnd"]).toBeGreaterThan(
        Date.now() + 360 * DAY,
      );
      expect(
        await rows(
          "select user_id, provider, provider_sub_id, provider_customer_id, plan from subscriptions order by plan",
        ),
      ).toEqual([
        {
          user_id: aliceId,
          provider: "creem",
          provider_sub_id: "sub_monthly",
          provider_customer_id: "cust_1",
          plan: "monthly",
        },
        {
          user_id: bobId,
          provider: "creem",
          provider_sub_id: "sub_yearly",
          provider_customer_id: "cust_1",
          plan: "yearly",
        },
      ]);
    });

    it("grants lifetime Pro for a one-time purchase, keyed by its order", async () => {
      await received(
        await webhook(env, checkoutCompleted(aliceId, "lifetime")),
      );
      const membership = await membershipOf(alice);
      expect(membership).toMatchObject({
        plan: "lifetime",
        status: "active",
        isPro: true,
        cancelAtPeriodEnd: false,
      });
      expect(membership["currentPeriodEnd"]).toBeUndefined();
      expect(
        await rows(
          "select provider_sub_id, current_period_end from subscriptions",
        ),
      ).toEqual([
        { provider_sub_id: "ord_lifetime", current_period_end: null },
      ]);
    });

    /** Alice's 60s english result: on the board. */
    async function aliceOnTheBoard(): Promise<void> {
      const saved = await send(alice, "POST", "/api/results", {
        result: completedEvent({
          mode2: "60",
          testDuration: 60,
          wpm: 80,
          rawWpm: 82,
          charStats: [400, 2, 0, 0],
          charTotal: 402,
        }),
      });
      expect(saved.status).toBe(200);
    }

    /** Alice's Pro on her user data, public profile and leaderboard entry. */
    async function premiumEverywhere(): Promise<unknown[]> {
      const profile = await received(
        await send(undefined, "GET", "/api/users/alice/profile"),
      );
      const board = await received(
        await send(
          undefined,
          "GET",
          "/api/leaderboards?language=english&mode=time&mode2=60",
        ),
      );
      const entries = (board["data"] as Json)["entries"] as Json[];
      return [
        (await userOf(alice))["isPremium"],
        (profile["data"] as Json)["isPremium"],
        entries[0]?.["isPremium"] ?? false,
      ];
    }

    it("shows Pro on the user, the public profile and the leaderboards", async () => {
      await aliceOnTheBoard();
      expect(await premiumEverywhere()).toEqual([false, false, false]);
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      expect(await premiumEverywhere()).toEqual([true, true, true]);
    });

    it("keeps Pro to the period's end once a cancel is scheduled", async () => {
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      const end = Date.now() + 20 * DAY;
      await received(
        await webhook(
          env,
          event(
            "subscription.scheduled_cancel",
            subscription({
              id: "sub_monthly",
              status: "scheduled_cancel",
              current_period_end_date: iso(end),
              canceled_at: iso(Date.now()),
            }),
          ),
        ),
      );
      expect(await membershipOf(alice)).toMatchObject({
        plan: "monthly",
        status: "active",
        isPro: true,
        currentPeriodEnd: end,
        cancelAtPeriodEnd: true,
      });
      // renewed after all
      await received(
        await webhook(
          env,
          event("subscription.paid", subscription({ id: "sub_monthly" })),
        ),
      );
      expect((await membershipOf(alice))["cancelAtPeriodEnd"]).toBe(false);
    });

    it.each([
      ["subscription.expired", "active", "expired"],
      ["subscription.unpaid", "active", "unpaid"],
      ["subscription.paused", "active", "paused"],
      ["subscription.past_due", "past_due", "past_due"],
    ])("%s takes Pro back", async (type, given, status) => {
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      // an expired subscription's object may still say active
      await received(
        await webhook(
          env,
          event(type, subscription({ id: "sub_monthly", status: given })),
        ),
      );
      expect(await membershipOf(alice)).toMatchObject({
        plan: "free",
        status: "active",
        isPro: false,
      });
      expect(await rows("select status from subscriptions")).toEqual([
        { status },
      ]);
    });

    it("keeps Pro to the period's end when canceled without a refund", async () => {
      await aliceOnTheBoard();
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      const end = Date.now() + 20 * DAY;
      // as Creem sends it, live: canceled, the period still paid
      await received(
        await webhook(
          env,
          event(
            "subscription.canceled",
            subscription({
              id: "sub_monthly",
              status: "canceled",
              current_period_end_date: iso(end),
              canceled_at: iso(Date.now()),
            }),
          ),
        ),
      );
      expect(await membershipOf(alice)).toMatchObject({
        plan: "monthly",
        status: "canceled",
        isPro: true,
        currentPeriodEnd: end,
        cancelAtPeriodEnd: true,
      });
      expect(await premiumEverywhere()).toEqual([true, true, true]);

      // the period ends
      await env.DB.prepare("update subscriptions set current_period_end = ?")
        .bind(Date.now() - 1000)
        .run();
      expect(await membershipOf(alice)).toMatchObject({
        plan: "free",
        isPro: false,
      });
      expect(await premiumEverywhere()).toEqual([false, false, false]);
    });

    it("gives no Pro for a canceled subscription whose period passed", async () => {
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      await received(
        await webhook(
          env,
          event(
            "subscription.canceled",
            subscription({
              id: "sub_monthly",
              status: "canceled",
              current_period_end_date: iso(Date.now() - DAY),
            }),
          ),
        ),
      );
      expect((await membershipOf(alice))["isPro"]).toBe(false);
    });

    it("takes Pro back on a refund, and the cancel after it doesn't return it", async () => {
      await aliceOnTheBoard();
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      const canceled = (): Json =>
        event(
          "subscription.canceled",
          subscription({
            id: "sub_monthly",
            status: "canceled",
            canceled_at: iso(Date.now()),
          }),
        );
      await received(await webhook(env, canceled()));
      expect((await membershipOf(alice))["isPro"]).toBe(true);

      await received(
        await webhook(
          env,
          event("refund.created", {
            object: "refund",
            subscription: { id: "sub_monthly", object: "subscription" },
            transaction: { subscription: "sub_monthly" },
          }),
        ),
      );
      expect((await membershipOf(alice))["isPro"]).toBe(false);
      expect(await premiumEverywhere()).toEqual([false, false, false]);
      // Creem cancels the refunded subscription: its period reads as paid
      await received(await webhook(env, canceled()));
      expect((await membershipOf(alice))["isPro"]).toBe(false);
      expect(await rows("select status from subscriptions")).toEqual([
        { status: "refunded" },
      ]);
      // a payment does bring it back
      await received(
        await webhook(
          env,
          event("subscription.paid", subscription({ id: "sub_monthly" })),
        ),
      );
      expect((await membershipOf(alice))["isPro"]).toBe(true);
    });

    it("tells a past buyer of their billing portal and purchases", async () => {
      expect(await membershipOf(alice)).toEqual({
        plan: "free",
        status: "active",
        isPro: false,
        hasBillingPortal: false,
        history: [],
      });
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      await received(
        await webhook(
          env,
          event("refund.created", {
            object: "refund",
            transaction: { subscription: "sub_monthly" },
          }),
        ),
      );
      await received(
        await webhook(env, checkoutCompleted(aliceId, "lifetime")),
      );
      await received(
        await webhook(
          env,
          event("refund.created", {
            object: "refund",
            transaction: { order: "ord_lifetime" },
          }),
        ),
      );
      const membership = await membershipOf(alice);
      expect(membership).toMatchObject({
        isPro: false,
        hasBillingPortal: true,
      });
      const history = membership["history"] as Json[];
      expect(history.map((it) => [it["plan"], it["status"]])).toEqual([
        ["lifetime", "refunded"],
        ["monthly", "refunded"],
      ]);
      expect(history[0]?.["currentPeriodEnd"]).toBeUndefined();
      expect(history[1]?.["currentPeriodEnd"]).toBeGreaterThan(Date.now());
      expect(history[1]?.["cancelAtPeriodEnd"]).toBe(false);
      expect(history[1]?.["updatedAt"]).toBeTypeOf("number");
      // nothing of Creem's ids
      expect(JSON.stringify(membership)).not.toMatch(/cust_|sub_|ord_|creem/);
      // and only to the user
      const profile = await received(
        await send(undefined, "GET", "/api/users/alice/profile"),
      );
      expect(JSON.stringify(profile)).not.toMatch(/history|hasBillingPortal/);
    });

    it("lists the latest 20 purchases", async () => {
      const insert = env.DB.prepare(
        "insert into subscriptions (id, user_id, provider, provider_sub_id, plan, status, current_period_end, cancel_at_period_end, updated_at) values (?, ?, 'creem', ?, 'monthly', 'expired', ?, 0, ?)",
      );
      await env.DB.batch(
        Array.from({ length: 25 }, (_, i) =>
          insert.bind(`row_${i}`, aliceId, `sub_${i}`, i * DAY, i * 1000),
        ),
      );
      const membership = await membershipOf(alice);
      const history = membership["history"] as Json[];
      expect(history).toHaveLength(20);
      expect(history[0]?.["updatedAt"]).toBe(24_000);
      expect(history[19]?.["updatedAt"]).toBe(5000);
      // no customer: no portal
      expect(membership["hasBillingPortal"]).toBe(false);
    });

    it.each(["refund.created", "dispute.created"])(
      "%s takes a subscription or lifetime purchase back",
      async (type) => {
        await received(
          await webhook(env, checkoutCompleted(aliceId, "monthly")),
        );
        await received(
          await webhook(env, checkoutCompleted(aliceId, "lifetime")),
        );
        await received(
          await webhook(
            env,
            event(type, {
              object: type.split(".")[0],
              subscription: { id: "sub_monthly", object: "subscription" },
              transaction: {
                subscription: "sub_monthly",
                order: "ord_monthly",
              },
            }),
          ),
        );
        // the lifetime purchase still stands
        expect(await membershipOf(alice)).toMatchObject({
          plan: "lifetime",
          isPro: true,
        });
        await received(
          await webhook(
            env,
            event(type, {
              object: type.split(".")[0],
              transaction: { order: "ord_lifetime", customer: "cust_1" },
              order: "ord_lifetime",
            }),
          ),
        );
        expect((await membershipOf(alice))["isPro"]).toBe(false);
        expect(await rows("select status from subscriptions")).toEqual([
          { status: "refunded" },
          { status: "refunded" },
        ]);
      },
    );

    it("updates a subscription's period from its later events", async () => {
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      const end = Date.now() + 60 * DAY;
      await received(
        await webhook(
          env,
          event(
            "subscription.update",
            subscription({
              id: "sub_monthly",
              current_period_end_date: iso(end),
            }),
          ),
        ),
      );
      expect((await membershipOf(alice))["currentPeriodEnd"]).toBe(end);
    });

    it("doesn't let an older event delivered late undo a newer one", async () => {
      await received(
        await webhook(env, checkoutCompleted(aliceId, "monthly"), {}),
      );
      const now = Date.now() + 1000 * DAY;
      await received(
        await webhook(
          env,
          event(
            "subscription.canceled",
            subscription({ id: "sub_monthly" }),
            now,
          ),
        ),
      );
      // a retry of an earlier renewal
      await received(
        await webhook(
          env,
          event(
            "subscription.paid",
            subscription({ id: "sub_monthly" }),
            now - 1000,
          ),
        ),
      );
      // still canceled: Pro to the period's end, no renewal
      expect(await membershipOf(alice)).toMatchObject({
        status: "canceled",
        cancelAtPeriodEnd: true,
      });
    });

    it("adds a subscription its checkout event hasn't announced yet", async () => {
      await received(
        await webhook(
          env,
          event(
            "subscription.paid",
            subscription({
              id: "sub_early",
              metadata: { userId: aliceId, plan: "monthly" },
            }),
          ),
        ),
      );
      expect(await membershipOf(alice)).toMatchObject({
        plan: "monthly",
        isPro: true,
      });
    });

    it("ignores, without failing, events for no known user or product", async () => {
      const warn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => undefined);
      for (const unknown of [
        checkoutCompleted("no_such_user", "monthly"),
        event("subscription.paid", subscription({ id: "sub_nobody" })),
        // not one of our products, and no plan said
        checkoutCompleted(aliceId, "monthly", {
          product: { id: "prod_other" },
          order: { id: "ord_other", product: "prod_other" },
          metadata: { userId: aliceId },
        }),
        event("refund.created", {
          object: "refund",
          transaction: { order: "ord_none" },
        }),
      ]) {
        expect(await received(await webhook(env, unknown))).toEqual({
          received: true,
        });
      }
      expect(await rows("select * from subscriptions")).toEqual([]);
      expect(warn).toHaveBeenCalled();
      expect((await membershipOf(alice))["isPro"]).toBe(false);
    });

    it("records but ignores events that change no membership", async () => {
      expect(
        await received(
          await webhook(env, event("credits.granted", { object: "credits" })),
        ),
      ).toEqual({ received: true });
      expect(await rows("select event_type from billing_events")).toEqual([
        { event_type: "credits.granted" },
      ]);
    });

    it("answers 400 for a signed body that isn't an event", async () => {
      for (const body of ["not json", "[]", JSON.stringify({ id: "evt_x" })]) {
        expect((await webhook(env, body)).status).toBe(400);
      }
    });

    it("ends Pro when the period passed, whatever the status says", async () => {
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      await env.DB.prepare("update subscriptions set current_period_end = ?")
        .bind(Date.now() - 1000)
        .run();
      expect((await membershipOf(alice))["isPro"]).toBe(false);
    });
  });

  describe("POST /api/billing/checkout", () => {
    const creemCheckout = (): ReturnType<typeof stubCreem> =>
      stubCreem(
        () =>
          new Response(
            JSON.stringify({
              id: "ch_1",
              checkout_url: "https://checkout.creem.io/ch_1",
              status: "pending",
            }),
          ),
      );

    it("starts a Creem checkout for the signed in user", async () => {
      const creem = creemCheckout();
      const response = await send(alice, "POST", "/api/billing/checkout", {
        plan: "yearly",
      });
      expect(await received(response)).toEqual({
        checkoutUrl: "https://checkout.creem.io/ch_1",
      });
      expect(creem.calls).toHaveLength(1);
      const sent = creem.calls[0];
      expect(sent?.url).toBe("https://test-api.creem.io/v1/checkouts");
      expect(sent?.headers.get("x-api-key")).toBe("creem_test_key");
      expect(sent?.body).toEqual({
        product_id: "prod_year",
        success_url: `${SITE}/pricing?checkout=success`,
        customer: { email: "a@example.com" },
        metadata: { userId: aliceId, plan: "yearly" },
      });
    });

    it("uses the live API with a live key", async () => {
      env = { ...billingEnv({ CREEM_API_KEY: "creem_live_key" }), DB: env.DB };
      const creem = creemCheckout();
      await received(
        await send(alice, "POST", "/api/billing/checkout", { plan: "monthly" }),
      );
      expect(creem.calls[0]?.url).toBe("https://api.creem.io/v1/checkouts");
    });

    it("needs a signed in user with a profile and a plan on sale", async () => {
      creemCheckout();
      expect(
        (
          await send(undefined, "POST", "/api/billing/checkout", {
            plan: "monthly",
          })
        ).status,
      ).toBe(401);
      const noProfile = await signUp(env, "c@example.com");
      expect(
        (
          await send(noProfile, "POST", "/api/billing/checkout", {
            plan: "monthly",
          })
        ).status,
      ).toBe(404);
      for (const plan of ["weekly", undefined, 1]) {
        expect(
          (await send(alice, "POST", "/api/billing/checkout", { plan })).status,
        ).toBe(422);
      }
      env = {
        ...billingEnv({ CREEM_PRODUCT_LIFETIME: undefined }),
        DB: env.DB,
      };
      const offSale = await send(alice, "POST", "/api/billing/checkout", {
        plan: "lifetime",
      });
      expect(offSale.status).toBe(422);
      expect(await offSale.json()).toEqual({ message: "没有这个会员方案" });
    });

    it("refuses a second purchase while lifetime or renewing", async () => {
      creemCheckout();
      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      const renewing = await send(alice, "POST", "/api/billing/checkout", {
        plan: "lifetime",
      });
      expect(renewing.status).toBe(409);
      expect(await renewing.json()).toEqual({ message: "你已经是 Pro 会员了" });

      // canceled at the period's end: may buy another plan
      await received(
        await webhook(
          env,
          event(
            "subscription.scheduled_cancel",
            subscription({ id: "sub_monthly", status: "scheduled_cancel" }),
          ),
        ),
      );
      await received(
        await send(alice, "POST", "/api/billing/checkout", {
          plan: "lifetime",
        }),
      );

      await received(
        await webhook(env, checkoutCompleted(aliceId, "lifetime")),
      );
      expect(
        (
          await send(alice, "POST", "/api/billing/checkout", {
            plan: "monthly",
          })
        ).status,
      ).toBe(409);
    });

    it("answers 502 when Creem fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      stubCreem(() => new Response("{}", { status: 500 }));
      const response = await send(alice, "POST", "/api/billing/checkout", {
        plan: "monthly",
      });
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({
        message: "支付服务暂时不可用，请稍后再试",
      });
      // a 200 without a checkout link
      stubCreem(
        () => new Response(JSON.stringify({ checkout_url: "javascript:x" })),
      );
      expect(
        (
          await send(alice, "POST", "/api/billing/checkout", {
            plan: "monthly",
          })
        ).status,
      ).toBe(502);
    });

    it("refuses a request from another site", async () => {
      const creem = creemCheckout();
      for (const headers of [
        { Origin: "https://evil.example" },
        { Origin: "null" },
      ]) {
        const response = await send(
          alice,
          "POST",
          "/api/billing/checkout",
          { plan: "monthly" },
          headers,
        );
        expect(response.status).toBe(403);
      }
      expect(creem.calls).toEqual([]);
    });
  });

  describe("POST /api/billing/portal", () => {
    it("opens the billing portal of the user's own Creem customer", async () => {
      const bob = await signUpWithProfile(env, "b@example.com", "bob");
      const creem = stubCreem(
        () =>
          new Response(
            JSON.stringify({
              customer_portal_link: "https://creem.io/my-orders/login/x",
            }),
          ),
      );
      expect((await send(alice, "POST", "/api/billing/portal")).status).toBe(
        404,
      );

      await received(await webhook(env, checkoutCompleted(aliceId, "monthly")));
      expect(
        await received(await send(alice, "POST", "/api/billing/portal")),
      ).toEqual({
        portalUrl: "https://creem.io/my-orders/login/x",
      });
      expect(creem.calls).toHaveLength(1);
      expect(creem.calls[0]?.url).toBe(
        "https://test-api.creem.io/v1/customers/billing",
      );
      expect(creem.calls[0]?.body).toEqual({ customer_id: "cust_1" });
      // not alice's
      const bobs = await send(bob, "POST", "/api/billing/portal");
      expect(bobs.status).toBe(404);
      expect(await bobs.json()).toEqual({ message: "还没有账单记录" });
      expect(creem.calls).toHaveLength(1);
    });

    it("needs a signed in user, from the site", async () => {
      stubCreem(() => new Response("{}"));
      expect(
        (await send(undefined, "POST", "/api/billing/portal")).status,
      ).toBe(401);
      expect(
        (
          await send(alice, "POST", "/api/billing/portal", undefined, {
            Origin: "https://evil.example",
          })
        ).status,
      ).toBe(403);
    });
  });

  describe("Pro limits", () => {
    async function makePro(): Promise<void> {
      await received(
        await webhook(env, checkoutCompleted(aliceId, "lifetime")),
      );
    }

    it("allows 50 tags and 50 presets for Pro, 10 otherwise", async () => {
      const add = async (
        path: string,
        body: (i: number) => Json,
        count: number,
      ): Promise<number[]> => {
        const statuses: number[] = [];
        for (let i = 0; i < count; i++) {
          statuses.push((await send(alice, "POST", path, body(i))).status);
        }
        return statuses;
      };
      const tag = (i: number): Json => ({ tagName: `t${i}` });
      const preset = (i: number): Json => ({ name: `p${i}`, config: {} });

      expect((await add("/api/users/tags", tag, 11)).at(-1)).toBe(409);
      expect((await add("/api/presets", preset, 11)).at(-1)).toBe(409);
      await makePro();
      const moreTags = await add("/api/users/tags", (i) => tag(i + 10), 41);
      expect(moreTags.slice(0, 40).every((it) => it === 200)).toBe(true);
      expect(moreTags.at(-1)).toBe(409);
      const morePresets = await add("/api/presets", (i) => preset(i + 10), 41);
      expect(morePresets.slice(0, 40).every((it) => it === 200)).toBe(true);
      expect(morePresets.at(-1)).toBe(409);
    });

    it("reads back 1000 results, 10000 for Pro, a page at a time", async () => {
      // 10050 results, straight in the database
      await env.DB.prepare(
        `with recursive n(i) as (select 1 union all select i + 1 from n where i < 10050)
          insert into results (id, user_id, timestamp, mode, mode2, language,
            punctuation, numbers, difficulty, lazy_mode, wpm, raw_wpm, acc,
            consistency, test_duration, data_json)
          select 'r' || i, ?, i, 'time', '15', 'english', 0, 0, 'normal', 0,
            60, 60, 100, 80, 15, '{}' from n`,
      )
        .bind(aliceId)
        .run();
      const page = async (query: string): Promise<Json[]> =>
        (await received(await send(alice, "GET", `/api/results${query}`)))[
          "data"
        ] as Json[];

      const first = await page("");
      expect(first).toHaveLength(1000);
      expect(first[0]?.["timestamp"]).toBe(10050);
      expect(await page("?offset=1000")).toEqual([]);
      expect(await page("?offset=500")).toHaveLength(500);

      await makePro();
      expect(await page("?offset=1000")).toHaveLength(1000);
      const last = await page("?offset=9500");
      expect(last).toHaveLength(500);
      expect(last.at(-1)?.["timestamp"]).toBe(51);
      expect(await page("?offset=10000")).toEqual([]);
      // one request is still at most 1000
      expect((await send(alice, "GET", "/api/results?limit=2000")).status).toBe(
        422,
      );
    });
  });
});
