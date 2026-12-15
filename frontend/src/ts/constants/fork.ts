/**
 * Switches for this fork (dazi.win). Upstream Monkeytype ships ads, third
 * party analytics, Sentry and a GitHub release check; this fork turns them off.
 */
type ForkFeatures = {
  ads: boolean;
  analytics: boolean;
  sentry: boolean;
  upstreamVersionCheck: boolean;
};

// plain constants, so the bundler drops the code (and the vendor chunks) they
// turn off
export const ANALYTICS_ENABLED = false;
export const SENTRY_ENABLED = false;

export const forkFeatures: ForkFeatures = {
  ads: false,
  analytics: ANALYTICS_ENABLED,
  sentry: SENTRY_ENABLED,
  upstreamVersionCheck: false,
};

/** Where this fork lives, and where it came from (GPL-3.0 attribution). */
export const forkInfo = {
  name: "打字赢",
  domain: "dazi.win",
  url: "https://dazi.win",
  repoUrl: "https://github.com/clzttt/dazi.win",
  issuesUrl: "https://github.com/clzttt/dazi.win/issues",
  upstreamUrl: "https://github.com/monkeytypegame/monkeytype",
} as const;
