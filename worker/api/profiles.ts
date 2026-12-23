/**
 * Public profiles (@monkeytype/contracts users paths): anyone can read a
 * user's by name (GET /api/users/:uidOrName/profile), and the user edits
 * their bio (PATCH /api/users/profile). A profile is what the user shows
 * on the site anyway: name, join date, bio, stats, personal bests (only from
 * results that passed the server's checks) and leaderboard ranks. Never the
 * email, sign-in methods, sessions or results themselves.
 */
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";

import * as schema from "../db/schema";
import { createDb } from "./auth";
import { getBoardRanks } from "./leaderboards";
import {
  type AppEnv,
  ApiError,
  getMembership,
  getPersonalBests,
  getTypingStats,
  jsonQuery,
  readJson,
  requireProfile,
} from "./common";

export const MAX_BIO_LENGTH = 250;

/** Control characters other than line breaks: never shown. */
// oxlint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0009\u000b-\u001f\u007f]/g;

export const profilesRoutes = new Hono<AppEnv>()
  .get("/:uidOrName/profile", async (c) => {
    const db = createDb(c.env);
    const key = c.req.param("uidOrName");
    // `?isUid` or `isUid=true` (the contract); the frontend sends false
    const isUid = jsonQuery(c)["isUid"];
    const byUid = isUid === "" || isUid === "true";
    const profile = await db
      .select()
      .from(schema.users)
      .where(
        byUid
          ? eq(schema.users.id, key)
          : sql`lower(${schema.users.username}) = ${key.toLowerCase()}`,
      )
      .get();
    if (profile === undefined) throw new ApiError(404, "用户不存在");

    const [membership, personalBests, typingStats] = await Promise.all([
      getMembership(db, profile.id),
      getPersonalBests(db, profile.id),
      getTypingStats(db, profile.id),
    ]);
    const shown = {
      name: profile.username,
      banned: profile.banned,
      addedAt: profile.createdAt.getTime(),
      typingStats,
      personalBests: { time: personalBests.time, words: personalBests.words },
      xp: profile.xp,
      streak: profile.streak,
      maxStreak: profile.streak,
      lbOptOut: false,
      isPremium: membership.isPro,
    };
    // as upstream: a banned user's shows no more than that
    if (profile.banned) {
      return c.json({ message: "Profile retrieved: banned user", data: shown });
    }
    const [allTimeLbs, last7DaysLbs] = await Promise.all([
      getBoardRanks(db, profile.id, "allTime"),
      getBoardRanks(db, profile.id, "last7Days"),
    ]);
    return c.json({
      message: "Profile retrieved",
      data: {
        ...shown,
        uid: profile.id,
        details: { bio: profile.bio ?? "" },
        allTimeLbs,
        last7DaysLbs,
      },
    });
  })
  .patch("/profile", async (c) => {
    const { user, db, profile } = await requireProfile(c);
    if (profile.banned) throw new ApiError(403, "该账号已被封禁");
    const body = await readJson(c);
    // only the bio: the client's other profile fields aren't offered here
    const raw = body["bio"] ?? "";
    if (typeof raw !== "string") throw new ApiError(422, "请求格式错误");
    // plain text: shown as text, never as HTML
    const bio = raw.replace(CONTROL_CHARACTERS, "").trim();
    if (bio.length > MAX_BIO_LENGTH) {
      throw new ApiError(422, `简介最多 ${MAX_BIO_LENGTH} 个字`);
    }
    await db
      .update(schema.users)
      .set({ bio: bio === "" ? null : bio })
      .where(eq(schema.users.id, user.id));
    return c.json({ message: "Profile updated", data: { bio } });
  });
