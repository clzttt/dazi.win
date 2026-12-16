/**
 * The account endpoints the client calls (@monkeytype/contracts paths):
 * /api/users and /api/configs. Responses are `{ message, data }`.
 */
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { Hono } from "hono";

import * as schema from "../db/schema";
import { type Db, COOKIE_PREFIX, PASSWORD_PROVIDER_ID, createDb } from "./auth";
import {
  type AppContext,
  type AppEnv,
  ApiError,
  type SessionUser,
  MAX_JSON_BYTES,
  byteLength,
  findProfile,
  getMembership,
  getPersonalBests,
  getTypingStats,
  isUniqueViolation,
  optionalString,
  readJson,
  requireAuth,
  requireProfile,
  requireUser,
} from "./common";
import { getAllTimeRanks } from "./leaderboards";
import { hashPassword } from "./password";
import { getResultTagIds, listTags, toTag } from "./tags";
import { verifyCaptcha } from "./turnstile";
import { isPlaceholderEmail } from "./wechat";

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
    const [profile, membership, personalBests, typingStats, tags, allTimeLbs] =
      await Promise.all([
        findProfile(db, user.id),
        getMembership(db, user.id),
        getPersonalBests(db, user.id),
        getTypingStats(db, user.id),
        listTags(db, user.id),
        getAllTimeRanks(db, user.id),
      ]);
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
        allTimeLbs,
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
        tags: tags.map(toTag),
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
      tags,
      resultTags,
      presets,
      subscriptions,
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
      listTags(db, user.id),
      getResultTagIds(db, user.id),
      db
        .select()
        .from(schema.presets)
        .where(eq(schema.presets.userId, user.id)),
      db
        .select()
        .from(schema.subscriptions)
        .where(eq(schema.subscriptions.userId, user.id))
        .orderBy(desc(schema.subscriptions.updatedAt)),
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
      // Pro: plans bought (payments themselves are with Creem)
      membership: subscriptions.map((row) => ({
        provider: row.provider,
        plan: row.plan,
        status: row.status,
        currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
        cancelAtPeriodEnd: row.cancelAtPeriodEnd,
        updatedAt: row.updatedAt.toISOString(),
      })),
      tags: tags.map(toTag),
      presets: presets.map((row) => ({
        id: row.id,
        name: row.name,
        config: JSON.parse(row.configJson) as unknown,
        settingGroups:
          row.settingGroupsJson === null
            ? null
            : (JSON.parse(row.settingGroupsJson) as unknown),
      })),
      results: results.map((row) => ({
        ...(JSON.parse(row.dataJson) as Record<string, unknown>),
        id: row.id,
        tags: resultTags.get(row.id) ?? [],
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
