/**
 * The account endpoints the client calls (@monkeytype/contracts paths):
 * /api/users, /api/configs, /api/presets. Responses are `{ message, data }`.
 */
import { and, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";

import * as schema from "../db/schema";
import {
  type Auth,
  type Db,
  COOKIE_PREFIX,
  PASSWORD_PROVIDER_ID,
  createDb,
  getAuth,
} from "./auth";
import { hashPassword } from "./password";
import { type Env, isSet } from "./env";
import { verifyCaptcha } from "./turnstile";
import { isPlaceholderEmail } from "./wechat";

export type AppEnv = { Bindings: Env };
export type AppContext = Context<AppEnv>;

/** An error the client shows: `{ message }` with this status. */
export class ApiError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 503;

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

type SessionUser = {
  id: string;
  /** null: none (a WeChat account) */
  email: string | null;
  sessionCreatedAt: Date;
};

async function requireUser(c: AppContext): Promise<SessionUser> {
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

// ---- usernames

const NAME_PATTERN = /^[0-9a-zA-Z_.-]{1,16}$/;
const RESERVED_NAMES = new Set([
  "admin",
  "administrator",
  "dazi",
  "daziwin",
  "mod",
  "moderator",
  "official",
  "root",
  "support",
  "system",
]);

/** Why the name can't be used, or undefined. */
async function checkName(db: Db, name: string): Promise<string | undefined> {
  if (!NAME_PATTERN.test(name)) {
    return "用户名为 1–16 位字母、数字、下划线、点或连字符";
  }
  if (RESERVED_NAMES.has(name.toLowerCase())) return "该用户名不可用";
  const taken = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(sql`lower(${schema.users.username}) = ${name.toLowerCase()}`)
    .get();
  return taken === undefined ? undefined : "该用户名已被占用";
}

// ---- membership

type Membership = {
  plan: string;
  status: string;
  isPro: boolean;
  currentPeriodEnd?: number;
  cancelAtPeriodEnd?: boolean;
};

const FREE: Membership = { plan: "free", status: "active", isPro: false };

async function getMembership(db: Db, userId: string): Promise<Membership> {
  const subscription = await db
    .select()
    .from(schema.subscriptions)
    .where(
      and(
        eq(schema.subscriptions.userId, userId),
        inArray(schema.subscriptions.status, ["active", "trialing"]),
      ),
    )
    .orderBy(desc(schema.subscriptions.updatedAt))
    .get();
  if (subscription === undefined) return FREE;
  const end = subscription.currentPeriodEnd?.getTime();
  if (end !== undefined && end < Date.now()) return FREE;
  return {
    plan: subscription.plan,
    status: subscription.status,
    isPro: true,
    currentPeriodEnd: end,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
  };
}

// ---- personal bests and typing stats

type PersonalBest = {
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

const PB_MODES = ["time", "words", "quote", "custom", "zen"] as const;
type PbMode = (typeof PB_MODES)[number];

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

type TypingStats = {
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

// ---- body parsing

/** The most a request body, or a saved config, may hold. */
const MAX_JSON_BYTES = 64 * 1024;

const byteLength = (text: string): number =>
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

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

/** How long a session counts as a fresh sign in, for deleting the account
 * (Better Auth's default `freshAge`). */
const FRESH_SESSION_MS = 24 * 60 * 60 * 1000;

/** Changing the email or password needs a sign in this recent: the client
 * asks for the password again right before. */
const REAUTH_WINDOW_MS = 10 * 60 * 1000;

function requireRecentSignIn(user: SessionUser): void {
  if (Date.now() - user.sessionCreatedAt.getTime() > REAUTH_WINDOW_MS) {
    throw new ApiError(401, "请重新输入密码后再试");
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function findPasswordAccount(
  db: Db,
  userId: string,
): Promise<{ id: string } | undefined> {
  return db
    .select({ id: schema.authAccounts.id })
    .from(schema.authAccounts)
    .where(
      and(
        eq(schema.authAccounts.userId, userId),
        eq(schema.authAccounts.providerId, PASSWORD_PROVIDER_ID),
      ),
    )
    .get();
}

/** Signs the user out everywhere. */
async function deleteSessions(db: Db, userId: string): Promise<void> {
  await db
    .delete(schema.authSessions)
    .where(eq(schema.authSessions.userId, userId));
}

// ---- verification email: one a minute

const RESEND_COOLDOWN_MS = 60 * 1000;

const cooldownId = (userId: string): string =>
  `verification-email-sent:${userId}`;

/**
 * Claims the user's next verification email: false while the last one is
 * under a minute old. A row in auth_verifications marks the send (Better
 * Auth's own tokens are JWTs, not rows); one insert claims it, so two
 * requests at once can't both send.
 */
export async function claimVerificationEmail(
  db: Db,
  userId: string,
  now = Date.now(),
): Promise<boolean> {
  const id = cooldownId(userId);
  await db
    .delete(schema.authVerifications)
    .where(
      and(
        eq(schema.authVerifications.id, id),
        lte(schema.authVerifications.expiresAt, new Date(now)),
      ),
    );
  const claimed = await db
    .insert(schema.authVerifications)
    .values({
      id,
      identifier: id,
      value: "sent",
      expiresAt: new Date(now + RESEND_COOLDOWN_MS),
      createdAt: new Date(now),
      updatedAt: new Date(now),
    })
    .onConflictDoNothing()
    .returning({ id: schema.authVerifications.id });
  return claimed.length > 0;
}

/** Gives the claim back, after a send that failed. */
async function releaseVerificationEmail(db: Db, userId: string): Promise<void> {
  await db
    .delete(schema.authVerifications)
    .where(eq(schema.authVerifications.id, cooldownId(userId)));
}

// ---- session cookies

const SESSION_COOKIES = ["session_token", "session_data", "dont_remember"];

/** Expires Better Auth's session cookies, both names (`__Secure-` on https). */
function clearSessionCookies(c: AppContext): void {
  for (const cookie of SESSION_COOKIES) {
    const name = `${COOKIE_PREFIX}.${cookie}`;
    const expired = "=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax";
    c.header("Set-Cookie", `${name}${expired}`, { append: true });
    c.header("Set-Cookie", `__Secure-${name}${expired}; Secure`, {
      append: true,
    });
  }
}

// ---- routes

export const usersRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const user = await requireUser(c);
    const db = createDb(c.env);
    const [profile, membership, personalBests, typingStats] = await Promise.all(
      [
        findProfile(db, user.id),
        getMembership(db, user.id),
        getPersonalBests(db, user.id),
        getTypingStats(db, user.id),
      ],
    );
    if (profile === undefined) throw new ApiError(404, "用户不存在");
    return c.json({
      message: "User data retrieved",
      data: {
        uid: profile.id,
        name: profile.username,
        email: user.email ?? "",
        addedAt: profile.createdAt.getTime(),
        personalBests,
        ...typingStats,
        typingStats,
        allTimeLbs: { time: {} },
        xp: profile.xp,
        streak: {
          length: profile.streak,
          maxLength: profile.streak,
          lastResultTimestamp: 0,
        },
        banned: profile.banned,
        isPremium: membership.isPro,
        profileDetails: { bio: profile.bio ?? "" },
        avatarUrl: profile.avatarUrl ?? undefined,
        tags: [],
        resultFilterPresets: [],
        inboxUnreadSize: 0,
        membership,
      },
    });
  })
  .post("/signup", async (c) => {
    const user = await requireUser(c);
    const body = await readJson(c);
    const name = optionalString(body["name"])?.trim() ?? "";
    const uid = optionalString(body["uid"]);
    if (uid !== undefined && uid !== user.id) {
      throw new ApiError(400, "账号信息不一致，请重新登录");
    }
    const db = createDb(c.env);
    if ((await findProfile(db, user.id)) !== undefined) {
      throw new ApiError(409, "你已经设置过用户名");
    }
    const problem = await checkName(db, name);
    if (problem !== undefined) throw new ApiError(409, problem);
    try {
      await db.insert(schema.users).values({ id: user.id, username: name });
    } catch (error) {
      // a sign up racing this one took the name (or this user's row)
      if (isUniqueViolation(error)) {
        throw new ApiError(409, "该用户名已被占用");
      }
      throw error;
    }
    return c.json({ message: "User created", data: null });
  })
  .get("/checkName/:name", async (c) => {
    const problem = await checkName(createDb(c.env), c.req.param("name"));
    return c.json({
      message: problem ?? "Name available",
      data: { available: problem === undefined },
    });
  })
  .delete("/", async (c) => {
    const user = await requireUser(c);
    const db = createDb(c.env);
    // an abandoned sign up (no username yet) goes right away; an account
    // needs a recent sign in
    const profile = await findProfile(db, user.id);
    const age = Date.now() - user.sessionCreatedAt.getTime();
    if (profile !== undefined && age > FRESH_SESSION_MS) {
      throw new ApiError(401, "请重新登录后再删除账号");
    }
    // cascades: sessions, sign-in methods, profile and all its data
    await db.delete(schema.authUsers).where(eq(schema.authUsers.id, user.id));
    // the session is gone: so are its cookies
    clearSessionCookies(c);
    return c.json({ message: "User deleted", data: null });
  })
  .get("/verificationEmail", async (c) => {
    const user = await requireUser(c);
    const db = createDb(c.env);
    const account = await db
      .select({
        email: schema.authUsers.email,
        verified: schema.authUsers.emailVerified,
      })
      .from(schema.authUsers)
      .where(eq(schema.authUsers.id, user.id))
      .get();
    if (account === undefined || isPlaceholderEmail(account.email)) {
      throw new ApiError(400, "该账号没有绑定邮箱");
    }
    if (account.verified) throw new ApiError(400, "邮箱已经验证过了");
    if (!(await claimVerificationEmail(db, user.id))) {
      throw new ApiError(429, "发送太频繁，请 1 分钟后再试");
    }
    const auth = await requireAuth(c);
    try {
      await auth.api.sendVerificationEmail({ body: { email: account.email } });
    } catch (error) {
      await releaseVerificationEmail(db, user.id);
      throw error;
    }
    return c.json({ message: "Verification email sent", data: null });
  })
  .patch("/email", async (c) => {
    const user = await requireUser(c);
    requireRecentSignIn(user);
    const body = await readJson(c);
    const newEmail =
      optionalString(body["newEmail"])?.trim().toLowerCase() ?? "";
    const previousEmail =
      optionalString(body["previousEmail"])?.trim().toLowerCase() ?? "";
    if (!EMAIL_PATTERN.test(newEmail) || newEmail.length > 254) {
      throw new ApiError(422, "邮箱格式不正确");
    }
    if (isPlaceholderEmail(newEmail)) throw new ApiError(422, "该邮箱不可用");
    const db = createDb(c.env);
    if ((await findPasswordAccount(db, user.id)) === undefined) {
      throw new ApiError(400, "该账号没有设置邮箱密码登录");
    }
    if (user.email === null || user.email.toLowerCase() !== previousEmail) {
      throw new ApiError(400, "当前邮箱不正确");
    }
    if (newEmail === previousEmail) {
      throw new ApiError(400, "新邮箱与当前邮箱相同");
    }
    const taken = await db
      .select({ id: schema.authUsers.id })
      .from(schema.authUsers)
      .where(eq(schema.authUsers.email, newEmail))
      .get();
    if (taken !== undefined) throw new ApiError(409, "该邮箱已被其他账号使用");
    try {
      await db
        .update(schema.authUsers)
        .set({ email: newEmail, emailVerified: false, updatedAt: new Date() })
        .where(eq(schema.authUsers.id, user.id));
    } catch (error) {
      // another account took the address since the check
      if (isUniqueViolation(error)) {
        throw new ApiError(409, "该邮箱已被其他账号使用");
      }
      throw error;
    }
    // the new address is to be verified: one email, as the resend's limit
    if (await claimVerificationEmail(db, user.id)) {
      const auth = await requireAuth(c);
      try {
        await auth.api.sendVerificationEmail({ body: { email: newEmail } });
      } catch (error) {
        // the email changed all the same: the user can resend at once
        console.error(error);
        await releaseVerificationEmail(db, user.id);
      }
    }
    // every device signs in again, with the new email
    await deleteSessions(db, user.id);
    clearSessionCookies(c);
    return c.json({ message: "Email updated", data: null });
  })
  .patch("/password", async (c) => {
    const user = await requireUser(c);
    requireRecentSignIn(user);
    const body = await readJson(c);
    const newPassword = optionalString(body["newPassword"]) ?? "";
    if (newPassword.length < 8 || newPassword.length > 64) {
      throw new ApiError(422, "密码长度需为 8–64 位");
    }
    const db = createDb(c.env);
    const account = await findPasswordAccount(db, user.id);
    if (account === undefined) {
      throw new ApiError(400, "该账号没有设置邮箱密码登录");
    }
    await db
      .update(schema.authAccounts)
      .set({ password: await hashPassword(newPassword), updatedAt: new Date() })
      .where(eq(schema.authAccounts.id, account.id));
    // every device signs in again, with the new password
    await deleteSessions(db, user.id);
    clearSessionCookies(c);
    return c.json({ message: "Password updated", data: null });
  })
  .post("/revokeAllTokens", async (c) => {
    const user = await requireUser(c);
    await deleteSessions(createDb(c.env), user.id);
    clearSessionCookies(c);
    return c.json({ message: "All tokens revoked", data: null });
  })
  .get("/export", async (c) => {
    const user = await requireUser(c);
    const db = createDb(c.env);
    const [
      account,
      methods,
      sessions,
      profile,
      config,
      results,
      personalBests,
    ] = await Promise.all([
      db
        .select({
          email: schema.authUsers.email,
          emailVerified: schema.authUsers.emailVerified,
          name: schema.authUsers.name,
          image: schema.authUsers.image,
          createdAt: schema.authUsers.createdAt,
        })
        .from(schema.authUsers)
        .where(eq(schema.authUsers.id, user.id))
        .get(),
      db
        .select({
          method: schema.authAccounts.providerId,
          linkedAt: schema.authAccounts.createdAt,
        })
        .from(schema.authAccounts)
        .where(eq(schema.authAccounts.userId, user.id)),
      db
        .select({
          createdAt: schema.authSessions.createdAt,
          expiresAt: schema.authSessions.expiresAt,
          ipAddress: schema.authSessions.ipAddress,
          userAgent: schema.authSessions.userAgent,
        })
        .from(schema.authSessions)
        .where(eq(schema.authSessions.userId, user.id)),
      findProfile(db, user.id),
      db
        .select({ json: schema.userConfigs.configJson })
        .from(schema.userConfigs)
        .where(eq(schema.userConfigs.userId, user.id))
        .get(),
      db
        .select()
        .from(schema.results)
        .where(eq(schema.results.userId, user.id))
        .orderBy(desc(schema.results.timestamp)),
      getPersonalBests(db, user.id),
    ]);
    const exported = {
      format: "dazi.win-account",
      version: 1,
      exportedAt: new Date().toISOString(),
      account: {
        id: user.id,
        email:
          account === undefined || isPlaceholderEmail(account.email)
            ? null
            : account.email,
        emailVerified: account?.emailVerified ?? false,
        // the name and picture a third party gave (WeChat: nickname, avatar)
        providerName: account?.name ?? null,
        providerImage: account?.image ?? null,
        createdAt: account?.createdAt.toISOString(),
        signInMethods: methods.map((it) => ({
          method: it.method === PASSWORD_PROVIDER_ID ? "password" : it.method,
          linkedAt: it.linkedAt.toISOString(),
        })),
        sessions: sessions.map((it) => ({
          createdAt: it.createdAt.toISOString(),
          expiresAt: it.expiresAt.toISOString(),
          ipAddress: it.ipAddress,
          userAgent: it.userAgent,
        })),
      },
      profile:
        profile === undefined
          ? null
          : {
              username: profile.username,
              bio: profile.bio,
              createdAt: profile.createdAt.toISOString(),
            },
      settings:
        config === undefined ? null : (JSON.parse(config.json) as unknown),
      personalBests,
      results: results.map((row) => ({
        ...(JSON.parse(row.dataJson) as Record<string, unknown>),
        id: row.id,
        flagged: row.flagged,
        isPb: row.isPb,
      })),
    };
    c.header(
      "Content-Disposition",
      'attachment; filename="dazi-win-account.json"',
    );
    return c.json(exported);
  })
  .post("/forgotPasswordEmail", async (c) => {
    const body = await readJson(c);
    const email = optionalString(body["email"])?.trim().toLowerCase() ?? "";
    const captcha = optionalString(body["captcha"]);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(422, "邮箱格式不正确");
    }
    if (
      !(await verifyCaptcha(
        c.env,
        captcha,
        c.req.header("CF-Connecting-IP") ?? null,
      ))
    ) {
      throw new ApiError(422, "人机验证未通过，请重试");
    }
    const auth = await requireAuth(c);
    // sent only when the account exists; the answer doesn't say
    await auth.api.requestPasswordReset({ body: { email } });
    return c.json({
      message: "如果该邮箱已注册，你将收到一封重置密码的邮件",
      data: null,
    });
  })
  .get("/customThemes", async (c) => {
    await requireProfile(c);
    return c.json({ message: "Custom themes retrieved", data: [] });
  });

/** The user's settings: the client's config, merged on save. */
export const configsRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const row = await db
      .select({ json: schema.userConfigs.configJson })
      .from(schema.userConfigs)
      .where(eq(schema.userConfigs.userId, user.id))
      .get();
    return c.json({
      message: "Configuration retrieved",
      data: row === undefined ? null : (JSON.parse(row.json) as unknown),
    });
  })
  .patch("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const changes = await readJson(c);
    const row = await db
      .select({ json: schema.userConfigs.configJson })
      .from(schema.userConfigs)
      .where(eq(schema.userConfigs.userId, user.id))
      .get();
    const previous =
      row === undefined
        ? {}
        : (JSON.parse(row.json) as Record<string, unknown>);
    const configJson = JSON.stringify({ ...previous, ...changes });
    if (byteLength(configJson) > MAX_JSON_BYTES) {
      throw new ApiError(413, "设置内容过大");
    }
    await db
      .insert(schema.userConfigs)
      .values({ userId: user.id, configJson })
      .onConflictDoUpdate({
        target: schema.userConfigs.userId,
        set: { configJson, updatedAt: new Date() },
      });
    return c.json({ message: "Configuration updated", data: null });
  })
  .delete("/", async (c) => {
    const { user, db } = await requireProfile(c);
    await db
      .delete(schema.userConfigs)
      .where(eq(schema.userConfigs.userId, user.id));
    return c.json({ message: "Configuration deleted", data: null });
  });

/** Presets: listed (none yet); saving comes with the next phase. */
export const presetsRoutes = new Hono<AppEnv>().get("/", async (c) => {
  await requireProfile(c);
  return c.json({ message: "Presets retrieved", data: [] });
});
