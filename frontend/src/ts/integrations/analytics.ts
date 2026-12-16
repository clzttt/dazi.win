import { ANALYTICS_ENABLED } from "../constants/fork";

/**
 * Usage events. This fork ships no third party analytics (upstream used
 * Firebase Analytics, whose SDK is gone with Firebase auth): events are
 * dropped, and activating does nothing. Kept as the one place to wire an
 * analytics service in.
 */
export async function logAnalyticsEvent(
  _eventName: string,
  _params?: Record<string, string>,
): Promise<void> {
  // no analytics service
}

export async function activateAnalytics(): Promise<void> {
  if (!ANALYTICS_ENABLED) return;
  console.warn("Analytics enabled, but no analytics service is configured");
}
