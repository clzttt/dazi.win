import {
  type MockInstance,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { createDb } from "../api/auth";
import type { Env } from "../api/env";
import { isGuardedPath } from "../api/origin";
import { claimVerificationEmail } from "../api/users";
import worker from "../index";
import { SITE, call, ctx, makeEnv, signUp, signUpWithProfile } from "./harness";

describe("same-origin check", () => {
  let env: Env;
  beforeEach(() => {
    env = makeEnv();
  });

  it("guards the account endpoints only", () => {
    expect(isGuardedPath("/api/users")).toBe(true);
    expect(isGuardedPath("/api/users/signup")).toBe(true);
    expect(isGuardedPath("/api/configs")).toBe(true);
    expect(isGuardedPath("/api/presets/")).toBe(true);
    expect(isGuardedPath("/api/results")).toBe(true);
    expect(isGuardedPath("/api/usersX")).toBe(false);
    expect(isGuardedPath("/api/auth/sign-in/email")).toBe(false);
  });

  it.each([
    ["POST", "/api/users/signup"],
    ["DELETE", "/api/users"],
    ["PATCH", "/api/configs"],
    ["DELETE", "/api/configs/"],
  ])("refuses %s %s from another site", async (method, path) => {
    const response = await call(env, method, path, {
      body: method === "DELETE" ? undefined : "{}",
      headers: { Origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ message: "请求来源不被允许" });
  });

  it("goes by Sec-Fetch-Site without an Origin", async () => {
    const without = async (
      headers: Record<string, string>,
    ): Promise<number> => {
      const request = new Request(`${SITE}/api/users/signup`, {
        method: "POST",
        body: "{}",
        headers,
      });
      return (await worker.fetch(request, env, ctx)).status;
    };
    expect(await without({ "Sec-Fetch-Site": "cross-site" })).toBe(403);
    expect(await without({ "Sec-Fetch-Site": "same-site" })).toBe(403);
    expect(await without({})).toBe(403);
    // through to the session check
    expect(await without({ "Sec-Fetch-Site": "same-origin" })).toBe(401);
    expect(await without({ "Sec-Fetch-Site": "none" })).toBe(401);
  });

  it("lets the site's own changes through", async () => {
    const response = await call(env, "POST", "/api/users/signup", {
      body: "{}",
    });
    expect(response.status).toBe(401);
  });

  it("lets reads through from anywhere", async () => {
    const response = await call(env, "GET", "/api/users", {
      headers: {
        Origin: "https://evil.example",
        "Sec-Fetch-Site": "cross-site",
      },
    });
    expect(response.status).toBe(401);
  });

  it("never sends a verification email for another site", async () => {
    const response = await call(env, "GET", "/api/users/verificationEmail", {
      headers: { "Sec-Fetch-Site": "cross-site" },
    });
    expect(response.status).toBe(403);
  });
});

describe("POST /api/users/signup", () => {
  it("refuses a name another sign up took meanwhile", async () => {
    const env = makeEnv();
    const cookie = await signUp(env);
    await signUp(env, "other@example.com");
    // the other account gets the name between the check and the insert
    await env.DB.exec(
      "CREATE TRIGGER race BEFORE INSERT ON users BEGIN " +
        "INSERT INTO users (id, username, created_at) SELECT id, " +
        "NEW.username, 0 FROM auth_users WHERE email = 'other@example.com'; END",
    );
    const response = await call(env, "POST", "/api/users/signup", {
      body: JSON.stringify({ name: "tester" }),
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ message: "该用户名已被占用" });
  });
});

describe("verification email", () => {
  let env: Env;
  let log: MockInstance<typeof console.log>;
  beforeEach(() => {
    env = makeEnv();
    // no RESEND_API_KEY: the link is logged
    log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("sends one a minute", async () => {
    const cookie = await signUp(env);
    const send = async (): Promise<Response> =>
      call(env, "GET", "/api/users/verificationEmail", {
        headers: { Cookie: cookie },
      });

    expect((await send()).status).toBe(200);
    const sent = log.mock.calls.length;
    expect(sent).toBeGreaterThan(0);

    const again = await send();
    expect(again.status).toBe(429);
    expect(await again.json()).toEqual({
      message: "发送太频繁，请 1 分钟后再试",
    });
    expect(log.mock.calls.length).toBe(sent);
  });

  it("claims one send per minute per user", async () => {
    const db = createDb(env);
    const now = Date.UTC(2026, 0, 1);
    expect(await claimVerificationEmail(db, "u1", now)).toBe(true);
    expect(await claimVerificationEmail(db, "u1", now + 59_000)).toBe(false);
    expect(await claimVerificationEmail(db, "u2", now + 59_000)).toBe(true);
    expect(await claimVerificationEmail(db, "u1", now + 60_000)).toBe(true);
  });

  it("can't be sent through Better Auth's own endpoint", async () => {
    const response = await call(
      env,
      "POST",
      "/api/auth/send-verification-email",
      { body: JSON.stringify({ email: "tester@example.com" }) },
    );
    expect(response.status).toBe(404);
  });
});

describe("password reset email", () => {
  let env: Env;
  let log: MockInstance<typeof console.log>;
  const GENERIC = {
    message: "如果该邮箱已注册，你将收到一封重置密码的邮件",
    data: null,
  };

  beforeEach(() => {
    env = makeEnv();
    log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const ask = async (email: string): Promise<Response> =>
    call(env, "POST", "/api/users/forgotPasswordEmail", {
      body: JSON.stringify({ email }),
    });

  /** Reset emails logged (no Resend key: sent to the console). */
  const resetEmails = (to: string): number =>
    log.mock.calls.filter(
      ([line]) =>
        typeof line === "string" &&
        line.includes(`To: ${to}\n`) &&
        line.includes("重置你的打字赢密码"),
    ).length;

  it("sends one a minute per address, and never says if it's registered", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await signUp(env, "tester@example.com");
    const answers: unknown[] = [];
    for (const email of [
      "tester@example.com",
      " Tester@Example.com ",
      "nobody@example.com",
      "nobody@example.com",
    ]) {
      const response = await ask(email);
      expect(response.status).toBe(200);
      answers.push(await response.json());
    }
    // registered or not, sent or held back: the same answer
    expect(answers).toEqual([GENERIC, GENERIC, GENERIC, GENERIC]);
    expect(resetEmails("tester@example.com")).toBe(1);
    expect(resetEmails("nobody@example.com")).toBe(0);
    // the cooldown keeps no address
    const rows = await env.DB.prepare(
      "select id from auth_verifications where id like 'password-reset-sent:%'",
    ).all<{ id: string }>();
    expect(rows.results).toHaveLength(2);
    expect(JSON.stringify(rows.results)).not.toContain("example.com");

    vi.setSystemTime(Date.now() + 59_000);
    await ask("tester@example.com");
    expect(resetEmails("tester@example.com")).toBe(1);
    vi.setSystemTime(Date.now() + 1000);
    expect((await ask("tester@example.com")).status).toBe(200);
    expect(resetEmails("tester@example.com")).toBe(2);
  });

  it("lets the address ask again at once when the send failed", async () => {
    env = { ...env, RESEND_API_KEY: "re_test" };
    await signUp(env, "tester@example.com");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const resend = vi.fn(
      async () => new Response("unavailable", { status: 503 }),
    );
    vi.stubGlobal("fetch", resend);
    expect(await (await ask("tester@example.com")).json()).toEqual(GENERIC);
    expect(await (await ask("tester@example.com")).json()).toEqual(GENERIC);
    expect(resend).toHaveBeenCalledTimes(2);
  });

  it("asks for the captcha only with both Turnstile keys", async () => {
    const siteverify = vi.fn(
      async () => new Response(JSON.stringify({ success: true })),
    );
    vi.stubGlobal("fetch", siteverify);
    const secretOnly = { ...env, TURNSTILE_SECRET_KEY: "secret" };
    const both = { ...secretOnly, TURNSTILE_SITE_KEY: "site" };
    const ask = async (vars: Env, captcha?: string): Promise<Response> =>
      call(vars, "POST", "/api/users/forgotPasswordEmail", {
        body: JSON.stringify({ email: "nobody@example.com", captcha }),
      });

    // no site key: the page can't show one, so none is asked for
    expect((await ask(secretOnly)).status).toBe(200);
    expect(siteverify).not.toHaveBeenCalled();

    const refused = await ask(both);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toEqual({
      message: "人机验证未通过，请重试",
    });
    expect((await ask(both, "token")).status).toBe(200);
    expect(siteverify).toHaveBeenCalledTimes(1);
  });

  it("can't be sent through Better Auth's own endpoint", async () => {
    await signUp(env, "tester@example.com");
    const response = await call(
      env,
      "POST",
      "/api/auth/request-password-reset",
      { body: JSON.stringify({ email: "tester@example.com" }) },
    );
    expect(response.status).toBe(404);
    expect(resetEmails("tester@example.com")).toBe(0);
  });
});

describe("request size", () => {
  let env: Env;
  beforeEach(() => {
    env = makeEnv();
  });

  it("refuses a body over 64 KiB, declared or not", async () => {
    const big = JSON.stringify({ email: "a@b.c", pad: "x".repeat(70_000) });
    // no Content-Length: as a chunked body
    const chunked = await call(env, "POST", "/api/users/forgotPasswordEmail", {
      body: big,
    });
    expect(chunked.status).toBe(413);

    const declared = await call(env, "POST", "/api/users/forgotPasswordEmail", {
      body: "{}",
      headers: { "Content-Length": "70000" },
    });
    expect(declared.status).toBe(413);
  });

  it("counts bytes, not characters", async () => {
    // 25k three-byte characters: 75 KB
    const body = JSON.stringify({ email: "a@b.c", pad: "字".repeat(25_000) });
    const response = await call(env, "POST", "/api/users/forgotPasswordEmail", {
      body,
    });
    expect(response.status).toBe(413);
  });

  it("refuses a config that grows past 64 KiB", async () => {
    const cookie = await signUpWithProfile(env);
    const patch = async (changes: object): Promise<number> =>
      (
        await call(env, "PATCH", "/api/configs", {
          body: JSON.stringify(changes),
          headers: { Cookie: cookie },
        })
      ).status;

    expect(await patch({ a: "x".repeat(40_000) })).toBe(200);
    // each change is small enough; together they're not
    expect(await patch({ b: "x".repeat(40_000) })).toBe(413);
    expect(await patch({ b: "x" })).toBe(200);
  });
});

describe("DELETE /api/users", () => {
  it("deletes the account and expires its cookies", async () => {
    const env = makeEnv();
    const cookie = await signUp(env);

    const response = await call(env, "DELETE", "/api/users", {
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(200);
    const cleared = response.headers.getSetCookie();
    for (const name of ["dazi.session_token", "__Secure-dazi.session_token"]) {
      expect(cleared).toContainEqual(
        expect.stringMatching(`^${name}=;.*Max-Age=0`),
      );
    }
    expect(cleared).toContainEqual(
      expect.stringMatching(/^__Secure-dazi\.session_token=;.*Secure/),
    );

    // gone: the old cookie signs nobody in, and the email is free again
    const after = await call(env, "GET", "/api/users", {
      headers: { Cookie: cookie },
    });
    expect(after.status).toBe(401);
    await signUp(env);
  });
});
