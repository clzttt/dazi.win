import { QueryClientProvider } from "@tanstack/solid-query";
import {
  RouterContextProvider,
  RouterProvider as RouteRenderer,
} from "@tanstack/solid-router";
import { createEffect, JSXElement, lazy, Show } from "solid-js";

import { queryClient } from "../../queries";
import { router } from "../../router/app-router";
import { getGlobalOffsetTop, isAppReady } from "../../states/core";
import { getRoutePage } from "../../states/router";
import { isFocusMode } from "../../states/test";
import { isTestFinished } from "../../test/engine/state";
import { cn } from "../../utils/cn";
import { convertRemToPixels } from "../../utils/numbers";
import { Advertisement } from "../common/Advertisement";
import { Anime } from "../common/anime";
import { DevTools } from "../dev/DevTools";
import { FocusModeExit } from "../layout/FocusModeExit";
import { Footer } from "../layout/footer/Footer";
import { Header } from "../layout/header/Header";
import { Overlays } from "../layout/overlays/Overlays";
import { Modals } from "../modals/Modals";
import { BarTimerProgress } from "../pages/test/live-stats/BarTimerProgress";
import { AnimeEngine } from "./AnimeEngine";
import { CustomBackground } from "./CustomBackground";
import { Font } from "./Font";
import { Funbox } from "./Funbox";
import { NoCssDetails } from "./NoCssDetails";
import { PreventSpaceScroll } from "./PreventSpaceScroll";
import { Theme } from "./Theme";

// below the first screen, so off the critical path
const HomeIntro = lazy(async () =>
  import("../layout/home-intro/HomeIntro").then((m) => ({
    default: m.HomeIntro,
  })),
);

export function App(): JSXElement {
  // on the root, not #app: the focus mode cursor rule then needs no :has(),
  // which is slow to match and invalidate on every style recalc
  createEffect(() => {
    document.documentElement.toggleAttribute("data-focused", isFocusMode());
  });

  // what index.html shows while the scripts load: the logo, or a preview
  // page's text (#prerender, also the copy for crawlers without JavaScript,
  // see vite-plugins/seo.ts). The app shows its own once ready
  createEffect(() => {
    if (!isAppReady()) return;
    document.getElementById("splash")?.remove();
    document.getElementById("prerender")?.remove();
  });

  return (
    <Providers>
      <AnimeEngine />
      <Overlays />
      <FocusModeExit />
      <CustomBackground />
      <Theme />
      <Font />
      <PreventSpaceScroll />
      <Funbox />
      <BarTimerProgress />
      <div id="solidmodals">
        <Modals />
      </div>
      <Anime
        id="app"
        class={cn("content-grid", { hidden: !isAppReady() })}
        initial={{ opacity: 0 }}
        animate={{ opacity: isAppReady() ? 1 : 0, duration: 250 }}
        style={{
          "padding-top": `${getGlobalOffsetTop() + convertRemToPixels(2)}px`,
        }}
      >
        <Header />
        <main class="full-width content-grid h-full">
          <Advertisement
            id="ad-vertical-left"
            visible={["on", "sellout"]}
            vertical
          />
          <RouteRenderer router={router} />
          <Advertisement
            id="ad-vertical-right"
            visible={["on", "sellout"]}
            vertical
          />
        </main>
        <Footer />
        <Advertisement id="ad-footer" visible={"sellout"} />
      </Anime>
      {/* after #app, which fills the first screen */}
      <Show
        when={
          isAppReady() &&
          getRoutePage() === "test" &&
          !isFocusMode() &&
          !isTestFinished()
        }
      >
        <HomeIntro />
      </Show>
      <DevTools />
      <NoCssDetails />
    </Providers>
  );
}

/** App-wide context providers. */
function Providers(props: { children: JSXElement }): JSXElement {
  return (
    <QueryClientProvider client={queryClient}>
      {/* lets <Link> etc. work outside the RouterProvider */}
      <RouterContextProvider router={router}>
        {/* a function: the provider calls it inside its context (plain
        children would be created before, when it reads its props) */}
        {() => props.children}
      </RouterContextProvider>
    </QueryClientProvider>
  );
}
