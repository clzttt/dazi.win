/**
 * What the API's routes share: errors, the signed in user and their profile,
 * membership, personal bests and typing stats, and reading JSON bodies.
 */
import { type SQL, desc, eq, sql } from "drizzle-orm";
import type { Context } from "hono";

import * as schema from "../db/schema";
import { type Auth, type Db, createDb, getAuth } from "./auth";
import { type Env, isSet } from "./env";

export type AppEnv = { Bindings: Env };
export type AppContext = Context<AppEnv>;

/** An error the client shows: `{ message }` with this status. */
export class ApiError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 502 | 503;

  constructor(status: ApiError["status"], message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Whether a query failed on a unique index. Drizzle wraps the database's
 * error (`DrizzleQueryError`, its message the query): the reason is in the
 * cause.
 */
export function isUniqueViolation(error: unknown): boolean {
  for (let e = error; e instanceof Error; e = e.cause) {
    if (e.message.includes("UNIQUE")) return true;
  }
  return false;
}

/** Better Auth, or a 503 while the secret isn't configured. */
export async function requireAuth(c: AppContext): Promise<Auth> {
  if (!isSet(c.env.BETTER_AUTH_SECRET)) {
    throw new ApiError(503, "账号系统尚未配置");
  }
  return getAuth(c.env);
}

export type SessionUser = {
  id: string;
  /** null: none (a WeChat account) */
  email: string | null;
  sessionCreatedAt: Date;
};

export async function requireUser(c: AppContext): Promise<SessionUser> {
  const auth = await requireAuth(c);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (session === null) throw new ApiError(401, "请先登录");
  return {
    id: session.user.id,
    email: session.user.email,
    sessionCreatedAt: new Date(session.session.createdAt),
  };
}

async function findProfile(
  db: Db,
  userId: string,
): Promise<typeof schema.users.$inferSelect | undefined> {
  return db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .get();
}

export type Profile = typeof schema.users.$inferSelect;

export { findProfile };

/** The signed in user with a username, or a 401/404. */
export async function requireProfile(
  c: AppContext,
): Promise<{ user: SessionUser; db: Db; profile: Profile }> {
  const user = await requireUser(c);
  const db = createDb(c.env);
  const profile = await findProfile(db, user.id);
  if (profile === undefined) throw new ApiError(404, "用户不存在");
  return { user, db, profile };
}

// ---- membership

/** One of the user's purchases, as the account page lists them: no
 * provider ids. */
export type MembershipHistoryEntry = {
  plan: string;
  status: string;
  /** ms; none: lifetime */
  currentPeriodEnd?: number;
  cancelAtPeriodEnd: boolean;
  /** paid once (WeChat Pay, Alipay): never renewed, so nothing canceled */
  oneTime: boolean;
  updatedAt: number;
};

export type Membership = {
  plan: string;
  status: string;
  isPro: boolean;
  currentPeriodEnd?: number;
  cancelAtPeriodEnd?: boolean;
  oneTime?: boolean;
  /** bought before (a Creem customer): the billing portal has their orders */
  hasBillingPortal: boolean;
  /** latest first, at most HISTORY_SIZE */
  history: MembershipHistoryEntry[];
};

const HISTORY_SIZE = 20;

type SubscriptionRow = typeof schema.subscriptions.$inferSelect;

/**
 * Whether a subscription row gives Pro `now`: active or trialing until its
 * period ends (a missed cancel event can't keep Pro past it; a lifetime
 * purchase has no end), and canceled but not refunded until the end of the
 * period paid for. Refunded, expired, unpaid, past due and paused rows
 * don't. The leaderboards' SQL (`premiumSql`) says the same.
 */
function isProRow(row: SubscriptionRow, now: number): boolean {
  const end = row.currentPeriodEnd?.getTime();
  if (row.status === "active" || row.status === "trialing") {
    return end === undefined || end >= now;
  }
  return row.status === "canceled" && end !== undefined && end >= now;
}

/** Waffo sells only single payments (billing/waffo.ts). */
const isOneTime = (row: SubscriptionRow): boolean => row.provider === "waffo";

/** `isProRow` in SQL, over the subscriptions aliased `s`. */
export function premiumSql(userIdColumn: SQL, now: number): SQL {
  return sql`exists (select 1 from subscriptions s where s.user_id = ${userIdColumn}
    and ((s.status in ('active', 'trialing')
        and (s.current_period_end is null or s.current_period_end >= ${now}))
      or (s.status = 'canceled'
        and s.current_period_end is not null
        and s.current_period_end >= ${now})))`;
}

/** The user's Pro (with several Pro rows, the one lasting longest), whether
 * they ever bought, and their purchases. The subscriptions table is the only
 * source of Pro: the billing webhook writes it. */
export async function getMembership(
  db: Db,
  userId: string,
): Promise<Membership> {
  const rows = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.userId, userId))
    .orderBy(desc(schema.subscriptions.updatedAt));
  const now = Date.now();
  const endOf = (row: SubscriptionRow): number =>
    row.currentPeriodEnd?.getTime() ?? Number.POSITIVE_INFINITY;
  const pro = rows
    .filter((row) => isProRow(row, now))
    .sort((a, b) => endOf(b) - endOf(a))[0];
  const account = {
    hasBillingPortal: rows.some((row) => row.providerCustomerId !== null),
    history: rows.slice(0, HISTORY_SIZE).map((row): MembershipHistoryEntry => ({
      plan: row.plan,
      status: row.status,
      currentPeriodEnd: row.currentPeriodEnd?.getTime(),
      cancelAtPeriodEnd: row.cancelAtPeriodEnd || row.status === "canceled",
      oneTime: isOneTime(row),
      updatedAt: row.updatedAt.getTime(),
    })),
  };
  if (pro === undefined) {
    return { plan: "free", status: "active", isPro: false, ...account };
  }
  return {
    plan: pro.plan,
    status: pro.status,
    isPro: true,
    currentPeriodEnd: pro.currentPeriodEnd?.getTime(),
    // canceled: no renewal, Pro until currentPeriodEnd
    cancelAtPeriodEnd: pro.cancelAtPeriodEnd || pro.status === "canceled",
    oneTime: isOneTime(pro),
    ...account,
  };
}

// ---- personal bests and typing stats

export type PersonalBest = {
  acc: number;
  consistency: number;
  difficulty: string;
  lazyMode: boolean;
  language: string;
  punctuation: boolean;
  numbers: boolean;
  raw: number;
  wpm: number;
  timestamp: number;
};

export const PB_MODES = ["time", "words", "quote", "custom", "zen"] as const;
export type PbMode = (typeof PB_MODES)[number];
export type PersonalBests = Record<PbMode, Record<string, PersonalBest[]>>;

/** The user's personal bests as the client keeps them: mode -> mode2 ->
 * one per language and options. */
export async function getPersonalBests(
  db: Db,
  userId: string,
): Promise<Record<PbMode, Record<string, PersonalBest[]>>> {
  const rows = await db
    .select()
    .from(schema.personalBests)
    .where(eq(schema.personalBests.userId, userId));
  const grouped: Record<PbMode, Record<string, PersonalBest[]>> = {
    time: {},
    words: {},
    quote: {},
    custom: {},
    zen: {},
  };
  for (const row of rows) {
    const mode = PB_MODES.find((it) => it === row.mode);
    if (mode === undefined) continue;
    (grouped[mode][row.mode2] ??= []).push({
      acc: row.acc,
      consistency: row.consistency,
      difficulty: row.difficulty,
      lazyMode: row.lazyMode,
      language: row.language,
      punctuation: row.punctuation,
      numbers: row.numbers,
      raw: row.raw,
      wpm: row.wpm,
      timestamp: row.timestamp,
    });
  }
  return grouped;
}

export type TypingStats = {
  completedTests: number;
  startedTests: number;
  /** seconds */
  timeTyping: number;
};

/** Tests finished and started (with restarts), and time spent typing
 * (with abandoned tests, without time away), from the saved results. */
export async function getTypingStats(
  db: Db,
  userId: string,
): Promise<TypingStats> {
  const stats = await db.get<{
    completed: number;
    restarts: number | null;
    seconds: number | null;
  }>(
    sql`select count(*) as completed,
      sum(coalesce(data_json ->> '$.restartCount', 0)) as restarts,
      sum(test_duration
        + coalesce(data_json ->> '$.incompleteTestSeconds', 0)
        - coalesce(data_json ->> '$.afkDuration', 0)) as seconds
      from results where user_id = ${userId}`,
  );
  const completed = stats?.completed ?? 0;
  return {
    completedTests: completed,
    startedTests: completed + Math.max(0, stats?.restarts ?? 0),
    timeTyping: Math.max(0, Math.round(stats?.seconds ?? 0)),
  };
}

// ---- query parsing

/**
 * The request's query, as the client meant it: its ts-rest client sends
 * values JSON-encoded where they would read as something else (`mode2="15"`,
 * since 15 alone would be a number), plain words as they are.
 */
export function jsonQuery(c: AppContext): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(c.req.query())) {
    if (value !== undefined) query[key] = decodeQueryValue(value);
  }
  return query;
}

function decodeQueryValue(value: string): string {
  if (!value.startsWith('"')) return value;
  try {
    const decoded: unknown = JSON.parse(value);
    return typeof decoded === "string" ? decoded : value;
  } catch {
    return value;
  }
}

// ---- body parsing

/** The most a request body, or a saved config, may hold. */
export const MAX_JSON_BYTES = 64 * 1024;

export const byteLength = (text: string): number =>
  new TextEncoder().encode(text).byteLength;

/** The JSON object in the body: 413 past `maxBytes`, 422 if not one. */
export async function readJson(
  c: AppContext,
  maxBytes = MAX_JSON_BYTES,
): Promise<Record<string, unknown>> {
  // a declared size refuses early; a chunked body declares none
  const declared = Number(c.req.header("Content-Length") ?? 0);
  if (declared > maxBytes) throw new ApiError(413, "请求内容过大");
  const text = await c.req.text();
  if (byteLength(text) > maxBytes) {
    throw new ApiError(413, "请求内容过大");
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(422, "请求格式错误");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ApiError(422, "请求格式错误");
  }
  return body as Record<string, unknown>;
}

export const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;
