/**
 * No ads for Pro. AdSense's script (index.html, the guide pages) shows Auto
 * ads once the site is approved. An online build loads it paused (the
 * inline script before it, vite-plugins/seo.ts), and this resumes it once
 * the visitor is known not to be Pro: signed out, or signed in without Pro.
 * For Pro it stays paused and any ad already placed is removed. The browser
 * remembers a Pro visitor (localStorage), so the guide pages, which don't
 * run the app, stay paused for them too. Offline builds: nothing to do.
 */
import { createEffect, createRoot } from "solid-js";

import { type AuthState, getAuthState } from "../auth/state";
import { type CachedUser, getUserData } from "../queries/user";
import { isOfflineMode } from "../utils/env";

/** Read by the guide pages' inline script: keep the name in step. */
export const AD_FREE_KEY = "adFree";

type AdsByGoogle = { pauseAdRequests?: number };

function adsByGoogle(): AdsByGoogle {
  const page = window as unknown as { adsbygoogle?: AdsByGoogle };
  page.adsbygoogle ??= [] as unknown as AdsByGoogle;
  return page.adsbygoogle;
}

/** Whether the visitor sees no ads; undefined until that's known. */
function isAdFree(
  authState: AuthState,
  user: CachedUser | undefined,
): boolean | undefined {
  if (authState === "unknown") return undefined;
  if (authState === "signedOut") return false;
  // signed in: once the user data is in
  return user?.isPremium;
}

function applyAdFree(adFree: boolean): void {
  try {
    if (adFree) localStorage.setItem(AD_FREE_KEY, "1");
    else localStorage.removeItem(AD_FREE_KEY);
  } catch {
    // storage blocked: this page still follows
  }
  adsByGoogle().pauseAdRequests = adFree ? 1 : 0;
  if (adFree) {
    // placed before the user turned out Pro (eg. just bought it)
    const placed = document.querySelectorAll(
      "ins.adsbygoogle, .google-auto-placed",
    );
    for (const ad of [...placed]) ad.remove();
  }
}

if (!isOfflineMode()) {
  createRoot(() => {
    createEffect(() => {
      const adFree = isAdFree(getAuthState(), getUserData());
      if (adFree !== undefined) applyAdFree(adFree);
    });
  });
}

export const __testing = { isAdFree, applyAdFree };
