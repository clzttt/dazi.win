import { beforeEach, describe, expect, it } from "vitest";

import type { Env } from "../api/env";
import { call, completedEvent, makeEnv, signUpWithProfile } from "./harness";

type Json = Record<string, unknown>;

/** What a profile may show: nothing about how the user signs in. */
const PUBLIC_FIELDS = new Set([
  "uid",
  "name",
  "banned",
  "addedAt",
  "typingStats",
  "personalBests",
  "xp",
  "streak",
  "maxStreak",
  "lbOptOut",
  "isPremium",
  "details",
  "allTimeLbs",
  "last7DaysLbs",
]);

describe("public profiles", () => {
  let env: Env;
  let cookie: string;
  beforeEach(async () => {
    env = makeEnv();
    cookie = await signUpWithProfile(env);
  });

  const send = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = { Cookie: cookie },
  ): Promise<Response> =>
    call(env, method, path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
    });

  async function profile(path = "/api/users/tester/profile"): Promise<Json> {
    // no cookie: a visitor
    const response = await call(env, "GET", path);
    expect(response.status).toBe(200);
    return (await response.json<Json>())["data"] as Json;
  }

  const ban = async (): Promise<void> => {
    await env.DB.prepare("update users set banned = 1").run();
  };

  it("shows a profile to anyone, by name in any case", async () => {
    await send("PATCH", "/api/users/profile", { bio: "每天练习打字" });
    await send("POST", "/api/results", { result: completedEvent() });
    // over the speed limit: saved, flagged, never a personal best
    await send("POST", "/api/results", {
      result: completedEvent({
        mode2: "15",
        testDuration: 15,
        wpm: 400,
        rawWpm: 401,
        timestamp: Date.now() - 500,
      }),
    });

    const response = await call(env, "GET", "/api/users/TESTER/profile");
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain("tester@example.com");
    const data = (JSON.parse(text) as Json)["data"] as Json;

    expect(Object.keys(data).filter((key) => !PUBLIC_FIELDS.has(key))).toEqual(
      [],
    );
    expect(data).toMatchObject({
      name: "tester",
      banned: false,
      details: { bio: "每天练习打字" },
      typingStats: { completedTests: 2 },
    });
    const pbs = data["personalBests"] as { time: Record<string, Json[]> };
    expect(pbs.time["30"]).toMatchObject([{ wpm: 80 }]);
    expect(pbs.time["15"]).toBeUndefined();
  });

  it("finds a profile by uid", async () => {
    const uid = (await profile())["uid"] as string;
    expect(await profile(`/api/users/${uid}/profile?isUid`)).toMatchObject({
      name: "tester",
    });
    expect(await profile(`/api/users/${uid}/profile?isUid=true`)).toMatchObject(
      { name: "tester" },
    );
  });

  it("finds a profile by name when the client says isUid=false", async () => {
    // the frontend always sends it
    expect(
      await profile("/api/users/tester/profile?isUid=false"),
    ).toMatchObject({ name: "tester" });
  });

  it("says when there's no such user", async () => {
    const response = await call(env, "GET", "/api/users/nobody/profile");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ message: "用户不存在" });
  });

  it("shows less of a banned user", async () => {
    await send("PATCH", "/api/users/profile", { bio: "hidden" });
    await ban();
    const data = await profile();
    expect(data["banned"]).toBe(true);
    expect(data).not.toHaveProperty("details");
    expect(data).not.toHaveProperty("uid");
    expect(data).not.toHaveProperty("allTimeLbs");
    expect(data).not.toHaveProperty("last7DaysLbs");
  });

  it("is on in the configuration", async () => {
    const response = await call(env, "GET", "/api/configuration");
    const data = (await response.json<Json>())["data"] as {
      users: { profiles: { enabled: boolean } };
    };
    expect(data.users.profiles.enabled).toBe(true);
  });

  describe("editing the bio", () => {
    it("keeps it as plain text", async () => {
      const bio = "<script>alert(1)</script>\u0007 hi\nthere ";
      const response = await send("PATCH", "/api/users/profile", { bio });
      expect(response.status).toBe(200);
      const saved = "<script>alert(1)</script> hi\nthere";
      expect(await response.json()).toEqual({
        message: "Profile updated",
        data: { bio: saved },
      });
      const user = (await (await send("GET", "/api/users")).json<Json>())[
        "data"
      ] as Json;
      expect(user["profileDetails"]).toEqual({ bio: saved });
    });

    it("takes 250 characters at most", async () => {
      expect(
        (await send("PATCH", "/api/users/profile", { bio: "字".repeat(250) }))
          .status,
      ).toBe(200);
      const response = await send("PATCH", "/api/users/profile", {
        bio: "字".repeat(251),
      });
      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({ message: "简介最多 250 个字" });
    });

    it("is the user's own, from the site's own page", async () => {
      expect(
        (await send("PATCH", "/api/users/profile", { bio: "x" }, {})).status,
      ).toBe(401);
      expect(
        (
          await send(
            "PATCH",
            "/api/users/profile",
            { bio: "x" },
            { Cookie: cookie, Origin: "https://evil.example" },
          )
        ).status,
      ).toBe(403);
    });

    it("is closed to a banned user", async () => {
      await ban();
      expect(
        (await send("PATCH", "/api/users/profile", { bio: "x" })).status,
      ).toBe(403);
    });
  });
});
