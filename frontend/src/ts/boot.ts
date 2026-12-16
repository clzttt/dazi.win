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
  // results kept in this browser: offline, and online for guests (and to
  // offer moving them to an account on sign in)
  void loadLocalResults();
  void fetchLatestVersion().then((data) => {
    if (data === null) return;
    setVersion(data);
  });

  // the auth provider is loaded on demand: the offline build never
  // downloads it
  const authStarted = isOfflineMode()
    ? startWithoutAuth()
    : import("./auth/providers/dazi").then(async ({ createDaziAuthProvider }) =>
        startAuth(await createDaziAuthProvider()),
      );
  // no analytics, ads or error reporting: nothing to ask consent for
  const accepted = Cookies.getAcceptedCookies();

  await configLoaded;
  await authStarted;

  if (accepted !== null) {
    Cookies.activateWhatsAccepted();
  }

  // what index.html shows while the scripts load (the logo, or a page's
  // text) is painted once before the app replaces it: on a fast load the
  // app can be ready before the first frame, leaving the page blank until
  // the app's own first paint
  await afterNextPaint();
  setAppReady(true);

  if (!isOfflineMode()) void ServerConfiguration.sync();

  registerServiceWorker();
}

/** Resolves once the next frame is painted (or after 100ms: hidden tabs get
 * no frames). */
async function afterNextPaint(): Promise<void> {
  await new Promise<void>((resolve) => {
    const fallback = setTimeout(resolve, 100);
    requestAnimationFrame(() => {
      // a task queued in a frame callback runs after that frame's paint
      setTimeout(() => {
        clearTimeout(fallback);
        resolve();
      }, 0);
    });
  });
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
