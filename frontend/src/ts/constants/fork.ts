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

export const forkFeatures: ForkFeatures = {
  ads: false,
  analytics: false,
  sentry: false,
  upstreamVersionCheck: false,
};

/** Where this fork lives, and where it came from (GPL-3.0 attribution). */
export const forkInfo = {
  name: "dazi.win",
  url: "https://dazi.win",
  repoUrl: "https://github.com/clzttt/dazi.win",
  issuesUrl: "https://github.com/clzttt/dazi.win/issues",
  upstreamUrl: "https://github.com/monkeytypegame/monkeytype",
} as const;
