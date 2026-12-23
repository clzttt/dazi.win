/**
 * The site's switches (GET /api/configuration): the client hides what's
 * off. Accounts, saved results, tags, presets, public profiles and the
 * 7 day and all-time leaderboards are on; daily and XP leaderboards and the rest stay
 * off until their endpoints exist. Premium (Pro) is on while billing is
 * configured (billing/plans.ts).
 */
import type { Configuration } from "@monkeytype/schemas/configuration";

import { isBillingEnabled } from "./billing/plans";
import type { Env } from "./env";

export const CONFIGURATION: Configuration = {
  maintenance: false,
  dev: { responseSlowdownMs: 0 },
  results: {
    savingEnabled: true,
    objectHashCheckEnabled: false,
    filterPresets: { enabled: false, maxPresetsPerUser: 0 },
    limits: { regularUser: 1000, premiumUser: 10000 },
    maxBatchSize: 1000,
    savedEventLog: {
      enabled: false,
      required: false,
      minWpm: 130,
      keys: ["time60"],
    },
  },
  quotes: {
    reporting: { enabled: false, maxReports: 0, contentReportLimit: 0 },
    submissionsEnabled: false,
    maxFavorites: 0,
  },
  admin: { endpointsEnabled: false },
  apeKeys: {
    endpointsEnabled: false,
    acceptKeys: false,
    maxKeysPerUser: 0,
    apeKeyBytes: 24,
    apeKeySaltRounds: 5,
  },
  users: {
    signUp: true,
    lastHashesCheck: { enabled: false, maxHashes: 0 },
    discordIntegration: { enabled: false },
    autoBan: { enabled: false, maxCount: 5, maxHours: 1 },
    profiles: { enabled: true },
    xp: {
      enabled: false,
      funboxBonus: 0,
      gainMultiplier: 0,
      maxDailyBonus: 0,
      minDailyBonus: 0,
      streak: { enabled: false, maxStreakDays: 0, maxStreakMultiplier: 0 },
    },
    inbox: { enabled: false, maxMail: 0 },
    premium: { enabled: false },
  },
  rateLimiting: {
    badAuthentication: { enabled: false, penalty: 0, flaggedStatusCodes: [] },
  },
  dailyLeaderboards: {
    enabled: false,
    maxResults: 0,
    leaderboardExpirationTimeInDays: 0,
    validModeRules: [],
    scheduleRewardsModeRules: [],
    topResultsToAnnounce: 1,
    xpRewardBrackets: [],
  },
  leaderboards: {
    // seconds typed (all results) before a user shows on the leaderboards:
    // low while the site is new, so the boards fill. Raise it (upstream: two
    // hours) as more people sign up
    minTimeTyping: 60,
    weeklyXp: { enabled: false, expirationTimeInDays: 0, xpRewardBrackets: [] },
  },
  connections: { enabled: false, maxPerUser: 100 },
};

/** The configuration this deployment serves: premium follows billing. */
export function getConfiguration(env: Env): Configuration {
  return {
    ...CONFIGURATION,
    users: {
      ...CONFIGURATION.users,
      premium: { enabled: isBillingEnabled(env) },
    },
  };
}
