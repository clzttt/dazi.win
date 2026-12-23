import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BillingPlans } from "../../../../src/ts/billing/api";
import type { Membership } from "../../../../src/ts/billing/membership";

const mocks = vi.hoisted(() => ({
  search: { checkout: undefined as "success" | undefined },
  replace: vi.fn(),
  plans: undefined as unknown as () => Promise<unknown>,
  goToCheckout: vi.fn(async () => undefined),
  goToBillingPortal: vi.fn(async () => undefined),
  navigate: vi.fn(async () => undefined),
  refreshUserData: vi.fn(async () => undefined),
}));

vi.mock("../../../../src/ts/router/search-params", () => ({
  useRouteSearch: () => ({
    search: () => mocks.search,
    replace: mocks.replace,
  }),
}));
vi.mock("../../../../src/ts/queries/billing", () => ({
  getBillingPlansQueryOptions: () => ({
    queryKey: ["billingPlans"],
    queryFn: async () => mocks.plans(),
  }),
}));
vi.mock("../../../../src/ts/billing/actions", () => ({
  goToCheckout: mocks.goToCheckout,
  goToBillingPortal: mocks.goToBillingPortal,
}));
vi.mock("../../../../src/ts/router/navigate", () => ({
  navigate: mocks.navigate,
}));
vi.mock("../../../../src/ts/ape/server-configuration", () => ({
  get: () => ({
    results: { limits: { regularUser: 1000, premiumUser: 10000 } },
  }),
}));

// the user data, as a signal: the page reads it reactively
const [membership, setMembership] = createSignal<Membership | undefined>();
vi.mock("../../../../src/ts/queries/user", () => ({
  getUserData: () => ({ membership: membership() }),
  refreshUserData: mocks.refreshUserData,
}));

import { PricingPage } from "../../../../src/ts/components/pages/pricing/PricingPage";
import { setTestUserId } from "../../../__harness__/auth-user";

const ON_SALE: BillingPlans = {
  enabled: true,
  plans: [
    { id: "monthly", price: "$2.99", interval: "month", recommended: false },
    { id: "yearly", price: "$24.99", interval: "year", recommended: false },
    { id: "lifetime", price: "$39.99", interval: "once", recommended: true },
  ],
};

const END = new Date(2027, 0, 15, 12).getTime();

function renderPage(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(() => (
    <QueryClientProvider client={queryClient}>
      <PricingPage />
    </QueryClientProvider>
  ));
}

const button = (name: string): HTMLElement =>
  screen.getByRole("button", { name });

describe("PricingPage", () => {
  beforeEach(() => {
    mocks.search.checkout = undefined;
    mocks.plans = async () => ON_SALE;
    setMembership(undefined);
    setTestUserId(null);
    vi.clearAllMocks();
    mocks.refreshUserData.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the plans, Free against Pro, and only perks that exist", async () => {
    renderPage();
    expect(await screen.findByText("$2.99")).toBeInTheDocument();
    expect(screen.getByText("$24.99")).toBeInTheDocument();
    expect(screen.getByText("$39.99")).toBeInTheDocument();
    expect(screen.getByText("推荐")).toBeInTheDocument();
    expect(screen.getByText("一次买断")).toBeInTheDocument();
    for (const perk of [
      "最近 10,000 条",
      "50 个",
      "公开主页和排行榜上显示",
      "不展示",
    ]) {
      expect(screen.getAllByText(perk).length).toBeGreaterThan(0);
    }
    expect(screen.getByText(/Merchant of Record/)).toBeInTheDocument();
  });

  it("sends a signed out visitor to sign in, not to pay", async () => {
    renderPage();
    const buy = await waitFor(() => screen.getAllByText("登录后购买"));
    expect(buy).toHaveLength(3);
    fireEvent.click(buy[1] as HTMLElement);
    await waitFor(() => {
      expect(mocks.navigate).toHaveBeenCalledWith({ to: "/login" });
    });
    expect(mocks.goToCheckout).not.toHaveBeenCalled();
  });

  it("opens the checkout of the plan a signed in user picks", async () => {
    setTestUserId("u1");
    setMembership({ plan: "free", status: "active", isPro: false });
    renderPage();
    fireEvent.click(await waitFor(() => button("选择年付")));
    await waitFor(() => {
      expect(mocks.goToCheckout).toHaveBeenCalledWith("yearly", "card");
    });
  });

  it("offers WeChat Pay and Alipay on the plans sold that way", async () => {
    setTestUserId("u1");
    mocks.plans = async () => ({
      ...ON_SALE,
      plans: ON_SALE.plans.map((plan) => ({
        ...plan,
        wallet: plan.id !== "monthly",
      })),
    });
    renderPage();
    const wallet = await waitFor(() =>
      screen.getAllByRole("button", { name: /^或用微信/ }),
    );
    expect(wallet).toHaveLength(2);
    expect(
      screen.getByText("或用微信 / 支付宝付一年，不续费"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Waffo/)).toBeInTheDocument();
    fireEvent.click(wallet[0] as HTMLElement);
    await waitFor(() => {
      expect(mocks.goToCheckout).toHaveBeenCalledWith("yearly", "wallet");
    });
  });

  it("doesn't mention WeChat Pay or Alipay while they are off", async () => {
    renderPage();
    await screen.findByText("$2.99");
    expect(screen.queryByText(/支付宝/)).toBeNull();
  });

  it("shows a renewing member their plan and the billing portal, no plans", async () => {
    setTestUserId("u1");
    setMembership({
      plan: "monthly",
      status: "active",
      isPro: true,
      currentPeriodEnd: END,
      cancelAtPeriodEnd: false,
      hasBillingPortal: true,
    });
    renderPage();
    expect(
      screen.getByText("Pro 月付，有效期至 2027-01-15，到期自动续费"),
    ).toBeInTheDocument();
    fireEvent.click(button("管理订阅与账单"));
    expect(mocks.goToBillingPortal).toHaveBeenCalled();
    // nothing to buy
    await Promise.resolve();
    expect(screen.queryByText("$2.99")).not.toBeInTheDocument();
  });

  it("shows a lifetime member no plans either", () => {
    setTestUserId("u1");
    setMembership({ plan: "lifetime", status: "active", isPro: true });
    renderPage();
    expect(screen.getByText("Pro 终身会员，永久有效")).toBeInTheDocument();
    expect(screen.queryByText("$39.99")).not.toBeInTheDocument();
  });

  it("offers the plans again once a subscription is canceled", async () => {
    setTestUserId("u1");
    setMembership({
      plan: "yearly",
      status: "active",
      isPro: true,
      currentPeriodEnd: END,
      cancelAtPeriodEnd: true,
    });
    renderPage();
    expect(
      screen.getByText("Pro 年付，已取消自动续费，2027-01-15 到期"),
    ).toBeInTheDocument();
    expect(await screen.findByText("$39.99")).toBeInTheDocument();
  });

  it("shows a past buyer, Pro no more, the way to their orders", async () => {
    setTestUserId("u1");
    setMembership({
      plan: "free",
      status: "active",
      isPro: false,
      hasBillingPortal: true,
    });
    renderPage();
    // and the plans
    expect(await screen.findByText("$24.99")).toBeInTheDocument();
    fireEvent.click(button("查看历史订单与账单"));
    expect(mocks.goToBillingPortal).toHaveBeenCalled();
  });

  it("shows no orders to someone who never bought", async () => {
    setTestUserId("u1");
    setMembership({
      plan: "free",
      status: "active",
      isPro: false,
      hasBillingPortal: false,
    });
    renderPage();
    expect(await screen.findByText("$24.99")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "查看历史订单与账单" }),
    ).not.toBeInTheDocument();
  });

  it("says so while Pro isn't on sale", async () => {
    mocks.plans = async () => ({ enabled: false, plans: [] });
    renderPage();
    expect(
      await screen.findByText("会员功能暂未开放，敬请期待。"),
    ).toBeInTheDocument();
  });

  describe("back from the checkout", () => {
    beforeEach(() => {
      mocks.search.checkout = "success";
      setTestUserId("u1");
      setMembership({ plan: "free", status: "active", isPro: false });
      vi.useFakeTimers();
    });

    it("waits for the payment, then welcomes the new member", async () => {
      mocks.refreshUserData.mockImplementation(async () => {
        // the webhook landed before the second reload
        if (mocks.refreshUserData.mock.calls.length === 2) {
          setMembership({ plan: "lifetime", status: "active", isPro: true });
        }
      });
      renderPage();
      expect(mocks.replace).toHaveBeenCalled();
      expect(screen.getByText("正在确认支付状态…")).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(2000);
      expect(screen.getByText("正在确认支付状态…")).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(2000);
      expect(
        screen.getByText("欢迎加入打字赢 Pro！会员权益已生效。"),
      ).toBeInTheDocument();
      expect(mocks.refreshUserData).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Pro 终身会员，永久有效")).toBeInTheDocument();
    });

    it("says the status may take a moment when it never arrives", async () => {
      renderPage();
      await vi.advanceTimersByTimeAsync(5 * 2000);
      expect(
        screen.getByText("支付已收到，状态同步可能需要几秒，请稍后刷新查看。"),
      ).toBeInTheDocument();
      expect(mocks.refreshUserData).toHaveBeenCalledTimes(5);
      // the url never granted Pro
      expect(screen.queryByText("当前方案")).not.toBeInTheDocument();
    });

    it("waits for nothing when signed out", () => {
      setTestUserId(null);
      renderPage();
      expect(mocks.replace).toHaveBeenCalled();
      expect(screen.queryByText("正在确认支付状态…")).not.toBeInTheDocument();
    });
  });
});
