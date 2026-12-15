import * as ServerConfiguration from "./ape/server-configuration";
import { loadFromLocalStorage } from "./config/lifecycle";
import * as Cookies from "./cookies";
import * as Psa from "./elements/psa";
import { startAuth, startWithoutAuth } from "./auth/actions";
import { initConnection } from "./states/connection";
import { setAppReady, setVersion } from "./states/core";
import { isDevEnvironment, isOfflineMode } from "./utils/env";
import { fetchLatestVersion } from "./utils/version";
import { loadLocalResults } from "./local-results/store";

/** App startup work that doesn't touch the DOM: starts the config load and
 * auth, then waits for both before the app is ready. Call once, right after
 * render. */
export async function boot(): Promise<void> {
  // before awaiting: PSAs show on the first auth state change
  initConnection();
  if (!isOfflineMode()) Psa.init();

  const configLoaded = loadFromLocalStorage();
  // no account: results, pbs and averages live in this browser
  if (isOfflineMode()) void loadLocalResults();
  void fetchLatestVersion().then((data) => {
    if (data === null) return;
    setVersion(data);
  });

  // firebase is loaded on demand: the offline build never downloads it
  const authStarted = isOfflineMode()
    ? startWithoutAuth()
    : import("./auth/providers/firebase").then(
        async ({ firebaseAuthProvider }) => startAuth(firebaseAuthProvider),
      );
  // no analytics, ads or error reporting: nothing to ask consent for
  const accepted = Cookies.getAcceptedCookies();

  await configLoaded;
  await authStarted;

  if (accepted !== null) {
    Cookies.activateWhatsAccepted();
  }

  setAppReady(true);

  if (!isOfflineMode()) void ServerConfiguration.sync();

  registerServiceWorker();
}

function registerServiceWorker(): void {
  if (isDevEnvironment()) {
    void navigator.serviceWorker
      .getRegistrations()
      .then(function (registrations) {
        for (const registration of registrations) {
          void registration.unregister();
        }
      });
  } else {
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("/sw.js", { scope: "/" })
          .then((registration) => {
            console.log(
              "ServiceWorker registration successful with scope: ",
              registration.scope,
            );
          })
          .catch((error: unknown) => {
            console.error("ServiceWorker registration failed: ", error);
          });
      });
    }
  }
}
