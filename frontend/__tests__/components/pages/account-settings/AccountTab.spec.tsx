import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Membership } from "../../../../src/ts/billing/membership";

const mocks = vi.hoisted(() => ({
  goToBillingPortal: vi.fn(async () => undefined),
  navigate: vi.fn(async () => undefined),
}));

vi.mock("../../../../src/ts/billing/actions", () => ({
  goToBillingPortal: mocks.goToBillingPortal,
}));
vi.mock("../../../../src/ts/router/navigate", () => ({
  navigate: mocks.navigate,
}));
// settings read their deep link: no router here
vi.mock("../../../../src/ts/router/search-params", () => ({
  useRouteSearch: () => ({ search: () => ({}), replace: vi.fn() }),
}));
// on sale: the configuration needs no query here
vi.mock("../../../../src/ts/billing/membership", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../../src/ts/billing/membership")
  >()),
  useBillingEnabled: () => () => true,
}));

const [membership, setMembership] = createSignal<Membership | undefined>();
vi.mock("../../../../src/ts/queries/user", () => ({
  getUserData: () => ({ name: "alice", membership: membership() }),
}));

import { AccountTab } from "../../../../src/ts/components/pages/account-settings/AccountTab";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const free = { plan: "free", status: "active", isPro: false };

const button = (name: string): HTMLElement | null =>
  screen.queryByRole("button", { name });

describe("AccountTab: 会员与账单", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMembership(undefined);
  });

  it("offers Pro to someone who never bought", () => {
    setMembership({ ...free, hasBillingPortal: false, history: [] });
    render(() => <AccountTab />);
    expect(screen.getByText("免费版")).toBeInTheDocument();
    expect(button("查看订单与账单")).toBeNull();
    fireEvent.click(button("了解 Pro") as HTMLElement);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/pricing" });
    // (the dom mock stubs querySelector)
    expect(document.querySelectorAll("[data-purchases]")).toHaveLength(0);
  });

  it("shows a past buyer their orders and purchases, Pro or not", () => {
    setMembership({
      ...free,
      hasBillingPortal: true,
      history: [
        {
          plan: "lifetime",
          status: "refunded",
          cancelAtPeriodEnd: false,
          updatedAt: new Date(2026, 11, 16, 12).getTime(),
        },
        {
          plan: "monthly",
          status: "canceled",
          currentPeriodEnd: NOW - DAY,
          cancelAtPeriodEnd: true,
          updatedAt: new Date(2026, 10, 2, 12).getTime(),
        },
      ],
    });
    render(() => <AccountTab />);
    fireEvent.click(button("查看订单与账单") as HTMLElement);
    expect(mocks.goToBillingPortal).toHaveBeenCalled();
    // and Pro, side by side
    expect(button("了解 Pro")).not.toBeNull();
    const purchases = [...document.querySelectorAll("[data-purchases] li")].map(
      (it) => it.textContent,
    );
    expect(purchases).toEqual([
      "终身 · 已退款 · 更新于 2026-12-16",
      expect.stringMatching(/^月付 · 已到期 · .+ 到期 · 更新于 2026-11-02$/),
    ]);
  });

  it("lets a member manage their subscription", () => {
    setMembership({
      plan: "yearly",
      status: "canceled",
      isPro: true,
      currentPeriodEnd: new Date(2027, 0, 15, 12).getTime(),
      cancelAtPeriodEnd: true,
      hasBillingPortal: true,
      history: [],
    });
    render(() => <AccountTab />);
    expect(
      screen.getByText("Pro 年付，已取消自动续费，2027-01-15 到期"),
    ).toBeInTheDocument();
    expect(button("管理订阅与账单")).not.toBeNull();
    expect(button("了解 Pro")).toBeNull();
  });
});
