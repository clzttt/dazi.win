import { describe, expect, it, vi } from "vitest";

import {
  canBuyPlan,
  describeMembership,
  describePurchase,
  type Membership,
  parseMembership,
  type Purchase,
  purchaseStatus,
  waitForPro,
} from "../../src/ts/billing/membership";

const end = new Date(2027, 0, 15, 12).getTime();

const monthly: Membership = {
  plan: "monthly",
  status: "active",
  isPro: true,
  currentPeriodEnd: end,
  cancelAtPeriodEnd: false,
};
const lifetime: Membership = {
  plan: "lifetime",
  status: "active",
  isPro: true,
};
const free: Membership = { plan: "free", status: "active", isPro: false };

describe("membership", () => {
  it("reads the user data's membership, or none", () => {
    expect(parseMembership(monthly)).toEqual(monthly);
    expect(parseMembership(undefined)).toBeUndefined();
    expect(parseMembership({ plan: "monthly" })).toBeUndefined();
  });

  it("says what the user has", () => {
    expect(describeMembership(undefined)).toBe("免费版");
    expect(describeMembership(free)).toBe("免费版");
    expect(describeMembership(monthly)).toBe(
      "Pro 月付，有效期至 2027-01-15，到期自动续费",
    );
    expect(
      describeMembership({
        ...monthly,
        plan: "yearly",
        cancelAtPeriodEnd: true,
      }),
    ).toBe("Pro 年付，已取消自动续费，2027-01-15 到期");
    expect(describeMembership(lifetime)).toBe("Pro 终身会员，永久有效");
    expect(
      describeMembership({
        ...monthly,
        plan: "yearly",
        cancelAtPeriodEnd: true,
        oneTime: true,
      }),
    ).toBe("Pro 年付，有效期至 2027-01-15，到期不续费");
  });

  it("lets the user buy unless lifetime or renewing", () => {
    expect(canBuyPlan(undefined)).toBe(true);
    expect(canBuyPlan(free)).toBe(true);
    expect(canBuyPlan(monthly)).toBe(false);
    expect(canBuyPlan(lifetime)).toBe(false);
    expect(canBuyPlan({ ...monthly, cancelAtPeriodEnd: true })).toBe(true);
  });
});

describe("purchases", () => {
  const now = new Date(2027, 0, 1, 12).getTime();
  const updatedAt = new Date(2026, 11, 16, 12).getTime();
  const purchase = (
    status: string,
    currentPeriodEnd: number | undefined,
    cancelAtPeriodEnd = false,
  ): Purchase => ({
    plan: "yearly",
    status,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    updatedAt,
  });

  it("names a purchase's state", () => {
    expect(purchaseStatus(purchase("active", end), now)).toBe("生效中");
    expect(purchaseStatus(purchase("active", end, true), now)).toBe(
      "已取消续费",
    );
    // canceled, not refunded: paid to the period's end
    expect(purchaseStatus(purchase("canceled", end, true), now)).toBe(
      "已取消续费",
    );
    expect(purchaseStatus(purchase("canceled", now - 1, true), now)).toBe(
      "已到期",
    );
    expect(purchaseStatus(purchase("refunded", end), now)).toBe("已退款");
    expect(purchaseStatus(purchase("expired", end), now)).toBe("已到期");
    expect(purchaseStatus(purchase("past_due", end), now)).toBe("扣款失败");
    expect(purchaseStatus(purchase("paused", end), now)).toBe("已暂停");
    expect(purchaseStatus(purchase("active", undefined), now)).toBe("生效中");
    // paid once: active, not a canceled renewal
    expect(
      purchaseStatus({ ...purchase("active", end, true), oneTime: true }, now),
    ).toBe("生效中");
  });

  it("says a purchase in a line", () => {
    expect(describePurchase(purchase("active", end), now)).toBe(
      "年付 · 生效中 · 有效期至 2027-01-15 · 更新于 2026-12-16",
    );
    expect(
      describePurchase(
        { ...purchase("active", undefined), plan: "lifetime" },
        now,
      ),
    ).toBe("终身 · 生效中 · 永久有效 · 更新于 2026-12-16");
    expect(describePurchase(purchase("refunded", end), now)).toBe(
      "年付 · 已退款 · 更新于 2026-12-16",
    );
    expect(
      describePurchase(
        purchase("expired", new Date(2026, 11, 20).getTime()),
        now,
      ),
    ).toBe("年付 · 已到期 · 2026-12-20 到期 · 更新于 2026-12-16");
  });
});

describe("waitForPro", () => {
  /** A sleep that records its waits and returns at once. */
  function fakeSleep(): {
    sleep: (ms: number) => Promise<void>;
    waits: number[];
  } {
    const waits: number[] = [];
    return {
      waits,
      sleep: async (ms) => {
        waits.push(ms);
      },
    };
  }

  it("confirms at once when the user is already Pro", async () => {
    const refresh = vi.fn(async () => undefined);
    const { sleep, waits } = fakeSleep();
    expect(await waitForPro({ isPro: () => true, refresh, sleep })).toBe(
      "confirmed",
    );
    expect(refresh).not.toHaveBeenCalled();
    expect(waits).toEqual([]);
  });

  it("reloads the user data every 2s until it says Pro", async () => {
    let pro = false;
    const refresh = vi.fn(async () => {
      // the webhook lands before the third reload
      if (refresh.mock.calls.length === 3) pro = true;
    });
    const { sleep, waits } = fakeSleep();
    expect(await waitForPro({ isPro: () => pro, refresh, sleep })).toBe(
      "confirmed",
    );
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([2000, 2000, 2000]);
  });

  it("gives up after 5 reloads, failed ones included", async () => {
    const refresh = vi
      .fn(async () => undefined)
      .mockRejectedValueOnce(new Error("offline"));
    const { sleep, waits } = fakeSleep();
    expect(await waitForPro({ isPro: () => false, refresh, sleep })).toBe(
      "timeout",
    );
    expect(refresh).toHaveBeenCalledTimes(5);
    expect(waits).toHaveLength(5);
  });

  it("waits for real between reloads by default", async () => {
    vi.useFakeTimers();
    try {
      const refresh = vi.fn(async () => undefined);
      const outcome = waitForPro({ isPro: () => false, refresh, attempts: 2 });
      await vi.advanceTimersByTimeAsync(1999);
      expect(refresh).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(refresh).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await outcome).toBe("timeout");
    } finally {
      vi.useRealTimers();
    }
  });
});
