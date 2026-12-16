import { describe, expect, it, vi } from "vitest";

import {
  canBuyPlan,
  describeMembership,
  type Membership,
  parseMembership,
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
  });

  it("lets the user buy unless lifetime or renewing", () => {
    expect(canBuyPlan(undefined)).toBe(true);
    expect(canBuyPlan(free)).toBe(true);
    expect(canBuyPlan(monthly)).toBe(false);
    expect(canBuyPlan(lifetime)).toBe(false);
    expect(canBuyPlan({ ...monthly, cancelAtPeriodEnd: true })).toBe(true);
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
