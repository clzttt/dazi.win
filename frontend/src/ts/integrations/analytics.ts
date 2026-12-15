import type { Analytics as AnalyticsType } from "firebase/analytics";
import { ANALYTICS_ENABLED } from "../constants/fork";
import { createErrorMessage } from "../utils/error";

let analytics: AnalyticsType | undefined;
let firebaseAnalytics: typeof import("firebase/analytics") | undefined;
// set before the app loads, so a second activation can't race the first
let activated = false;

export async function logAnalyticsEvent(
  eventName: string,
  params?: Record<string, string>,
): Promise<void> {
  if (analytics === undefined || firebaseAnalytics === undefined) {
    console.log("Analytics unavailable");
    return;
  }
  try {
    firebaseAnalytics.logEvent(analytics, eventName, params);
  } catch (e) {
    console.log("Analytics unavailable");
  }
}

export async function activateAnalytics(): Promise<void> {
  if (!ANALYTICS_ENABLED) return;
  if (activated) {
    console.warn("Analytics already activated");
    return;
  }
  activated = true;
  console.log("Activating Analytics");
  try {
    // loaded on demand: firebase stays out of the first load
    firebaseAnalytics = await import("firebase/analytics");
    const { getFirebaseApp } = await import("./firebase-app");
    analytics = firebaseAnalytics.getAnalytics(await getFirebaseApp());
    firebaseAnalytics.setAnalyticsCollectionEnabled(analytics, true);
    document.body.insertAdjacentHTML(
      "beforeend",
      `
    <script
    async
    src="https://www.googletagmanager.com/gtag/js?id=UA-165993088-1"
  ></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag() {
      dataLayer.push(arguments);
    }
    gtag("js", new Date());

    gtag("config", "UA-165993088-1");
  </script>`,
    );
  } catch (e) {
    // a later cookie accept can try again
    analytics = undefined;
    activated = false;
    console.error(createErrorMessage(e, "Failed to activate analytics"));
  }
}
