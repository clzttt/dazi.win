/**
 * Leaving for the checkout of a plan, or Creem's billing portal. A
 * failure shows a notification and the page stays.
 */
import { tr } from "../i18n";
import { hideLoaderBar, showLoaderBar } from "../states/loader-bar";
import { showErrorNotification } from "../states/notifications";
import {
  createCheckout,
  createPortalLink,
  type PayBy,
  type PlanId,
} from "./api";

async function leaveFor(
  getUrl: () => Promise<string>,
  failure: string,
): Promise<void> {
  showLoaderBar();
  try {
    window.location.assign(await getUrl());
  } catch (e) {
    showErrorNotification(
      `${failure}${tr("：", ": ")}${e instanceof Error ? e.message : String(e)}`,
    );
  } finally {
    hideLoaderBar();
  }
}

export async function goToCheckout(
  plan: PlanId,
  payBy: PayBy = "card",
): Promise<void> {
  return leaveFor(
    async () => createCheckout(plan, payBy),
    tr("无法打开支付页面", "Couldn't open checkout"),
  );
}

export async function goToBillingPortal(): Promise<void> {
  return leaveFor(
    createPortalLink,
    tr("无法打开账单管理", "Couldn't open billing"),
  );
}
