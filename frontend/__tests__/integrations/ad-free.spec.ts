import { afterEach, describe, expect, it } from "vitest";

import { __testing, AD_FREE_KEY } from "../../src/ts/integrations/ad-free";
import type { CachedUser } from "../../src/ts/queries/user";

const { isAdFree, applyAdFree } = __testing;

const user = (isPremium: boolean): CachedUser =>
  ({ isPremium }) as unknown as CachedUser;

const paused = (): number | undefined =>
  (window as unknown as { adsbygoogle?: { pauseAdRequests?: number } })
    .adsbygoogle?.pauseAdRequests;

describe("ad-free", () => {
  afterEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
  });

  it("knows a visitor's ads once their account is known", () => {
    expect(isAdFree("unknown", undefined)).toBeUndefined();
    expect(isAdFree("signedOut", undefined)).toBe(false);
    // signed in, the user data still loading
    expect(isAdFree("signedIn", undefined)).toBeUndefined();
    expect(isAdFree("signedIn", user(false))).toBe(false);
    expect(isAdFree("signedIn", user(true))).toBe(true);
  });

  it("keeps AdSense paused for Pro and removes placed ads", () => {
    document.body.innerHTML = `<ins class="adsbygoogle"></ins>
      <div class="google-auto-placed"></div><main class="keep"></main>`;
    applyAdFree(true);
    expect(paused()).toBe(1);
    expect(localStorage.getItem(AD_FREE_KEY)).toBe("1");
    // (the dom mock stubs querySelector: count with querySelectorAll)
    expect(document.querySelectorAll(".adsbygoogle")).toHaveLength(0);
    expect(document.querySelectorAll(".google-auto-placed")).toHaveLength(0);
    expect(document.querySelectorAll(".keep")).toHaveLength(1);
  });

  it("resumes AdSense for everyone else", () => {
    applyAdFree(true);
    applyAdFree(false);
    expect(paused()).toBe(0);
    expect(localStorage.getItem(AD_FREE_KEY)).toBeNull();
  });
});
