/**
 * The D1 schema. Migrations: `pnpm --filter @dazi/worker db:generate`
 * (drizzle-kit, into worker/migrations), applied with
 * `wrangler d1 migrations apply dazi-db --local|--remote`.
 *
 * - `auth_*`: Better Auth's own tables (users, sessions, linked sign-in
 *   methods, email and password-reset tokens); field names are Better
 *   Auth's, columns snake_case
 * - the rest: the app's data, keyed by the Better Auth user id
 *
 * Times are Unix milliseconds (`timestamp_ms`: Date in code).
 */
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// column builders: drizzle's inferred types are what the tables need
// oxlint-disable-next-line explicit-function-return-type
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());
// oxlint-disable-next-line explicit-function-return-type
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date());

// ---- Better Auth

export const authUsers = sqliteTable("auth_users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** lowercase; a WeChat user without one gets an internal placeholder
   * (`…@wechat.invalid`), never sent to the client */
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const authSessions = sqliteTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("auth_sessions_user_id_idx").on(t.userId)],
);

/** A sign-in method of a user: `credential` (password), google, apple,
 * wechat; one per provider account. */
export const authAccounts = sqliteTable(
  "auth_accounts",
  {
    id: text("id").primaryKey(),
    /** the provider's id for the account (WeChat: unionid, else openid) */
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp_ms",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp_ms",
    }),
    scope: text("scope"),
    /** the password hash, for `credential` */
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("auth_accounts_provider_account_idx").on(
      t.providerId,
      t.accountId,
    ),
    index("auth_accounts_user_id_idx").on(t.userId),
  ],
);

/** Email verification and password reset tokens, OAuth state. */
export const authVerifications = sqliteTable(
  "auth_verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("auth_verifications_identifier_idx").on(t.identifier)],
);

// ---- app

/** A signed up user: created once they pick a username (POST
 * /api/users/signup), after their first sign in. */
export const users = sqliteTable(
  "users",
  {
    id: text("id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    username: text("username").notNull(),
    bio: text("bio"),
    avatarUrl: text("avatar_url"),
    xp: integer("xp").notNull().default(0),
    streak: integer("streak").notNull().default(0),
    banned: integer("banned", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  // unique ignoring case: look names up with lower(username)
  (t) => [
    uniqueIndex("users_username_lower_idx").on(sql`lower(${t.username})`),
  ],
);

/** The user's settings, as the client's config JSON. */
export const userConfigs = sqliteTable("user_configs", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  configJson: text("config_json").notNull(),
  updatedAt: updatedAt(),
});

export const results = sqliteTable(
  "results",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** when the test finished */
    timestamp: integer("timestamp").notNull(),
    mode: text("mode").notNull(),
    mode2: text("mode2").notNull(),
    language: text("language").notNull(),
    punctuation: integer("punctuation", { mode: "boolean" }).notNull(),
    numbers: integer("numbers", { mode: "boolean" }).notNull(),
    difficulty: text("difficulty").notNull(),
    lazyMode: integer("lazy_mode", { mode: "boolean" }).notNull(),
    wpm: real("wpm").notNull(),
    rawWpm: real("raw_wpm").notNull(),
    acc: real("acc").notNull(),
    consistency: real("consistency").notNull(),
    testDuration: real("test_duration").notNull(),
    isPb: integer("is_pb", { mode: "boolean" }).notNull().default(false),
    /** failed the server's checks (anticheat, impossible stats): kept, but
     * out of pbs and leaderboards */
    flagged: integer("flagged", { mode: "boolean" }).notNull().default(false),
    /** may be a personal best: not flagged, no quote, funbox or bail out
     * that rules it out */
    pbEligible: integer("pb_eligible", { mode: "boolean" })
      .notNull()
      .default(false),
    /** the whole result as the client sent it (char stats, chart, funbox) */
    dataJson: text("data_json").notNull(),
  },
  (t) => [
    index("results_user_timestamp_idx").on(t.userId, t.timestamp),
    // a 7 day leaderboard: one mode and language, the latest results
    index("results_leaderboard_idx").on(
      t.mode,
      t.mode2,
      t.language,
      t.timestamp,
    ),
    // one row per test: a retried save or a repeated import changes nothing
    uniqueIndex("results_dedupe_idx").on(
      t.userId,
      t.timestamp,
      t.mode,
      t.mode2,
      t.wpm,
      t.acc,
    ),
  ],
);

/** A user's best result per mode (the all-time leaderboards read these). */
export const personalBests = sqliteTable(
  "personal_bests",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mode: text("mode").notNull(),
    mode2: text("mode2").notNull(),
    language: text("language").notNull(),
    punctuation: integer("punctuation", { mode: "boolean" }).notNull(),
    numbers: integer("numbers", { mode: "boolean" }).notNull(),
    difficulty: text("difficulty").notNull(),
    lazyMode: integer("lazy_mode", { mode: "boolean" }).notNull(),
    wpm: real("wpm").notNull(),
    acc: real("acc").notNull(),
    raw: real("raw").notNull(),
    consistency: real("consistency").notNull(),
    timestamp: integer("timestamp").notNull(),
    resultId: text("result_id").references(() => results.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    primaryKey({
      name: "personal_bests_mode_pk",
      columns: [
        t.userId,
        t.mode,
        t.mode2,
        t.language,
        t.punctuation,
        t.numbers,
        t.difficulty,
        t.lazyMode,
      ],
    }),
    // an all-time leaderboard: one mode and language, by speed
    index("personal_bests_leaderboard_idx").on(
      t.mode,
      t.mode2,
      t.language,
      t.punctuation,
      t.numbers,
      t.wpm,
    ),
  ],
);

export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** the tag's personal bests, as the user's (mode -> mode2 -> list) */
    personalBestsJson: text("personal_bests_json").notNull().default("{}"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tags_user_name_idx").on(t.userId, t.name)],
);

export const resultTags = sqliteTable(
  "result_tags",
  {
    resultId: text("result_id")
      .notNull()
      .references(() => results.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.resultId, t.tagId] }),
    index("result_tags_tag_idx").on(t.tagId),
  ],
);

export const presets = sqliteTable(
  "presets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    configJson: text("config_json").notNull(),
    /** a partial preset: the settings groups it sets (JSON list); null for
     * a full one */
    settingGroupsJson: text("setting_groups_json"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("presets_user_idx").on(t.userId)],
);

// ---- billing (Phase 4: Creem)

export const subscriptions = sqliteTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    /** eg. creem */
    provider: text("provider").notNull(),
    providerCustomerId: text("provider_customer_id"),
    providerSubId: text("provider_sub_id").notNull(),
    plan: text("plan").notNull(),
    /** the provider's status: active, trialing, past_due, canceled… */
    status: text("status").notNull(),
    currentPeriodEnd: integer("current_period_end", { mode: "timestamp_ms" }),
    cancelAtPeriodEnd: integer("cancel_at_period_end", { mode: "boolean" })
      .notNull()
      .default(false),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("subscriptions_provider_sub_idx").on(
      t.provider,
      t.providerSubId,
    ),
    index("subscriptions_user_idx").on(t.userId),
  ],
);

/** Every webhook event handled, by the provider's event id: a redelivered
 * event is skipped. */
export const billingEvents = sqliteTable("billing_events", {
  eventId: text("event_id").primaryKey(),
  provider: text("provider").notNull(),
  eventType: text("event_type").notNull(),
  payloadJson: text("payload_json").notNull(),
  processedAt: integer("processed_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
