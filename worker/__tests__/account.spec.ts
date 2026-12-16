import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "../db/schema";
import { createDb } from "../api/auth";
import type { Env } from "../api/env";
import { call, cookiesOf, makeEnv, signUp, signUpWithProfile } from "./harness";

type Json = Record<string, unknown>;

describe("account settings", () => {
  let env: Env;
  let cookie: string;
  beforeEach(async () => {
    env = makeEnv();
    // no RESEND_API_KEY: emails are logged
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    cookie = await signUpWithProfile(env);
  });

  const send = async (
    method: string,
    path: string,
    body?: unknown,
    as = cookie,
  ): Promise<Response> =>
    call(env, method, path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { Cookie: as },
    });

  const signIn = async (email: string, password: string): Promise<Response> =>
    call(env, "POST", "/api/auth/sign-in/email", {
      body: JSON.stringify({ email, password }),
    });

  /** Makes the session an old one: signed in long before. */
  async function ageSessions(): Promise<void> {
    await createDb(env)
      .update(schema.authSessions)
      .set({ createdAt: new Date(Date.now() - 60 * 60 * 1000) });
  }

  describe("PATCH /api/users/password", () => {
    it("changes the password and signs out everywhere", async () => {
      const response = await send("PATCH", "/api/users/password", {
        newPassword: "N3wPassw0rd!",
      });
      expect(response.status).toBe(200);
      expect(response.headers.getSetCookie()).toContainEqual(
        expect.stringMatching(/^dazi\.session_token=;.*Max-Age=0/),
      );
      expect((await send("GET", "/api/users")).status).toBe(401);

      expect((await signIn("tester@example.com", "Passw0rd!")).status).toBe(
        401,
      );
      expect((await signIn("tester@example.com", "N3wPassw0rd!")).status).toBe(
        200,
      );
    });

    it("needs a recent sign in", async () => {
      await ageSessions();
      const response = await send("PATCH", "/api/users/password", {
        newPassword: "N3wPassw0rd!",
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        message: "请重新输入密码后再试",
      });
    });

    it("refuses a short password", async () => {
      const response = await send("PATCH", "/api/users/password", {
        newPassword: "short",
      });
      expect(response.status).toBe(422);
    });
  });

  describe("PATCH /api/users/email", () => {
    it("changes the email, to be verified, and signs out everywhere", async () => {
      const response = await send("PATCH", "/api/users/email", {
        newEmail: "New@Example.com",
        previousEmail: "tester@example.com",
      });
      expect(response.status).toBe(200);
      expect(response.headers.getSetCookie()).toContainEqual(
        expect.stringMatching(/^dazi\.session_token=;.*Max-Age=0/),
      );
      expect((await send("GET", "/api/users")).status).toBe(401);
      expect(await createDb(env).select().from(schema.authSessions)).toEqual(
        [],
      );

      expect((await signIn("tester@example.com", "Passw0rd!")).status).toBe(
        401,
      );
      const signedIn = await signIn("new@example.com", "Passw0rd!");
      expect(signedIn.status).toBe(200);
      const user = (
        await (
          await send("GET", "/api/users", undefined, cookiesOf(signedIn))
        ).json<Json>()
      )["data"] as Json;
      expect(user["email"]).toBe("new@example.com");
    });

    it("lets the user resend at once when the email failed", async () => {
      env.RESEND_API_KEY = "re_test";
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("down", { status: 500 })),
      );
      try {
        const response = await send("PATCH", "/api/users/email", {
          newEmail: "new@example.com",
          previousEmail: "tester@example.com",
        });
        expect(response.status).toBe(200);
      } finally {
        vi.unstubAllGlobals();
      }
      // no cooldown left behind
      expect(
        await createDb(env).select().from(schema.authVerifications),
      ).toEqual([]);
    });

    it("keeps the cooldown when the email went out", async () => {
      await send("PATCH", "/api/users/email", {
        newEmail: "new@example.com",
        previousEmail: "tester@example.com",
      });
      const rows = await createDb(env)
        .select({ id: schema.authVerifications.id })
        .from(schema.authVerifications);
      expect(rows).toEqual([
        { id: expect.stringMatching(/^verification-email-sent:/) as string },
      ]);
    });

    it("refuses an email another account has", async () => {
      await signUp(env, "other@example.com");
      const response = await send("PATCH", "/api/users/email", {
        newEmail: "other@example.com",
        previousEmail: "tester@example.com",
      });
      expect(response.status).toBe(409);
    });

    it("refuses an email another account took meanwhile", async () => {
      // another sign up gets the address between the check and the update
      await env.DB.exec(
        "CREATE TRIGGER race BEFORE UPDATE OF email ON auth_users BEGIN " +
          "INSERT INTO auth_users (id, name, email, created_at, updated_at) " +
          "VALUES ('racer', 'racer', NEW.email, 0, 0); END",
      );
      const response = await send("PATCH", "/api/users/email", {
        newEmail: "new@example.com",
        previousEmail: "tester@example.com",
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        message: "该邮箱已被其他账号使用",
      });
    });

    it("needs the current email", async () => {
      const response = await send("PATCH", "/api/users/email", {
        newEmail: "new@example.com",
        previousEmail: "someone@example.com",
      });
      expect(response.status).toBe(400);
    });
  });

  it("signs out every device", async () => {
    const second = cookiesOf(await signIn("tester@example.com", "Passw0rd!"));
    const response = await send("POST", "/api/users/revokeAllTokens");
    expect(response.status).toBe(200);
    expect((await send("GET", "/api/users")).status).toBe(401);
    expect((await send("GET", "/api/users", undefined, second)).status).toBe(
      401,
    );
  });

  it("exports the account's data", async () => {
    await send("PATCH", "/api/configs", { theme: "8008" });
    await send("POST", "/api/results/import", {
      results: [
        {
          timestamp: Date.now() - 60_000,
          mode: "time",
          mode2: "30",
          language: "english",
          punctuation: false,
          numbers: false,
          difficulty: "normal",
          lazyMode: false,
          funbox: [],
          wpm: 70,
          rawWpm: 72,
          acc: 96,
          consistency: 70,
          testDuration: 30,
          charStats: [180, 3, 0, 0],
          pbEligible: true,
        },
      ],
    });

    const response = await send("GET", "/api/users/export");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="dazi-win-account.json"',
    );
    const exported = await response.json<Json>();
    expect(exported).toMatchObject({
      format: "dazi.win-account",
      account: {
        email: "tester@example.com",
        signInMethods: [{ method: "password" }],
      },
      profile: { username: "tester" },
      settings: { theme: "8008" },
    });
    expect(exported["results"]).toHaveLength(1);
    const sessions = (exported["account"] as { sessions: Json[] }).sessions;
    expect(sessions).toHaveLength(1);
    expect(typeof sessions[0]?.["createdAt"]).toBe("string");
    expect((exported["personalBests"] as { time: Json }).time).toHaveProperty(
      "30",
    );
  });

  it("exports only for a signed in user", async () => {
    const response = await call(env, "GET", "/api/users/export");
    expect(response.status).toBe(401);
  });
});
