// The app's router instance: real auth and query client, the router type
// registration, and app-only side effects (title, og:url, focus, ads).
// Importing it creates the router - tests use createAppRouter instead

import { t } from "../i18n";
import { createEffect, createRoot, on } from "solid-js";
import { reinstateAds } from "../integrations/ads";
import { signOut } from "../auth/actions";
import { getUserDataLoadState, reloadUserData } from "../session-data";
import { getAuthState, isAuthAvailable } from "../auth/state";
import { queryClient } from "../queries";
import { getRoutePage, getVisiblePage } from "../states/router";
import { setFocusMode } from "../states/test";
import type { PageName } from "./routes";
import { updateTitle } from "../utils/misc";
import { pageMeta } from "virtual:seo-meta";
import { capitalizeFirstLetterOfEachWord } from "../utils/strings";
import { createRouterAuth } from "./create-router-auth";
import { createAppRouter } from "./create-router";
import { setRouter } from "./instance";

const auth = createRouterAuth({
  isAvailable: isAuthAvailable,
  authState: getAuthState,
  userDataLoadState: getUserDataLoadState,
  reloadUserData,
  signOut,
});

export const router = createAppRouter({ queryClient, auth });

declare module "@tanstack/solid-router" {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- module augmentation needs an interface
  interface Register {
    router: typeof router;
  }
}

setRouter(router);

let isInitialLoad = true;
let prevPage: PageName = "loading";

router.subscribe("onResolved", () => {
  updateOpenGraphUrl();

  if (isInitialLoad) {
    isInitialLoad = false;
    document.body.classList.remove("loading");
  }

  const page = getRoutePage();
  if (page === prevPage) return;
  prevPage = page;

  updatePageTitle(page);
  setFocusMode(false);
});

// ads follow the page on screen: the old one has faded out (see
// isTestPageHidingAds)
createRoot(() =>
  createEffect(on(getVisiblePage, () => void reinstateAds(), { defer: true })),
);

function updatePageTitle(page: PageName): void {
  // the head the route's prerendered HTML has (content/*.md), so the page
  // looks the same to crawlers with and without JavaScript
  const meta = pageMeta[page === "test" ? "/" : `/${page}`];
  if (meta !== undefined) {
    updateTitle(meta.title);
    setHeadTag('meta[name="description"]', "content", meta.description);
    setHeadTag('link[rel="canonical"]', "href", meta.canonical);
  } else if (page === "test") {
    updateTitle();
  } else {
    updateTitle(`${t(capitalizeFirstLetterOfEachWord(page))} | 打字赢`);
  }
}

/** Sets an attribute of a tag the prerendered head has, if it is there. */
function setHeadTag(selector: string, attribute: string, value: string): void {
  document.head.querySelector(selector)?.setAttribute(attribute, value);
}

function updateOpenGraphUrl(): void {
  let tag = document.querySelector('meta[property="og:url"]');
  if (tag === null) {
    tag = document.createElement("meta");
    tag.setAttribute("property", "og:url");
    document.head.appendChild(tag);
  }
  // like the canonical: no query or hash
  tag.setAttribute(
    "content",
    `${window.location.origin}${window.location.pathname}`,
  );
}
