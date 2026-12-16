/**
 * The API, on /api/*: Better Auth at /api/auth/*, and the endpoints the
 * client calls (@monkeytype/contracts). Responses are JSON, never cached.
 */
import { Hono } from "hono";

import { billingRoutes } from "./billing/routes";
import { getConfiguration } from "./configuration";
import { getCaptchaSiteKey, getEnabledMethods, getSiteUrl } from "./env";
import { checkRequestOrigin } from "./origin";
import { leaderboardsRoutes } from "./leaderboards";
import { presetsRoutes } from "./presets";
import { profilesRoutes } from "./profiles";
import { resultsRoutes } from "./results";
import { tagsRoutes } from "./tags";
import { type AppEnv, ApiError, requireAuth } from "./common";
import { configsRoutes, usersRoutes } from "./users";

export const api = new Hono<AppEnv>().basePath("/api");

api.use("*", async (c, next) => {
  await next();
  c.res.headers.set("Cache-Control", "no-store");
  c.res.headers.set("X-Content-Type-Options", "nosniff");
});

api.onError((error, c) => {
  if (error instanceof ApiError) {
    return c.json({ message: error.message }, error.status);
  }
  console.error(error);
  return c.json({ message: "服务器出错了，请稍后再试" }, 500);
});

api.notFound((c) => c.json({ message: "未找到该接口" }, 404));

// account endpoints: changes only from the site itself (see origin.ts)
api.use("*", async (c, next) => {
  const refused = checkRequestOrigin(c.req.raw, c.req.path, getSiteUrl(c.env));
  if (refused !== undefined) throw new ApiError(403, refused);
  await next();
});

// the sign-in methods this deployment offers, eg. ["password","google"]
api.get("/auth/providers", (c) => c.json(getEnabledMethods(c.env)));

// the captcha the page shows on sign up and password reset: read at run
// time, so a build needs no key, and setting or deleting the secret turns
// it on or off
api.get("/auth/captcha", (c) => c.json({ siteKey: getCaptchaSiteKey(c.env) }));

api.on(["GET", "POST"], "/auth/*", async (c) =>
  (await requireAuth(c)).handler(c.req.raw),
);

api.get("/configuration", (c) =>
  c.json({ message: "Configuration retrieved", data: getConfiguration(c.env) }),
);

// announcements: none
api.get("/psas", (c) => c.json({ message: "PSAs retrieved", data: [] }));

api.route("/users/tags", tagsRoutes);
api.route("/users", profilesRoutes);
api.route("/users", usersRoutes);
api.route("/configs", configsRoutes);
api.route("/presets", presetsRoutes);
api.route("/results", resultsRoutes);
api.route("/leaderboards", leaderboardsRoutes);
api.route("/billing", billingRoutes);
