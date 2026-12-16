import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// the harness mocks the provider for every other spec (mock-auth.ts)
vi.unmock("../../../src/ts/auth/providers/dazi");
vi.mock("virtual:env-config", () => ({
  envConfig: {
    backendUrl: "/api",
    offline: false,
    turnstileSiteKey: "built-in",
  },
}));

import { createDaziAuthProvider } from "../../../src/ts/auth/providers/dazi";
import { AuthError, AuthUser } from "../../../src/ts/auth/providers/types";
import {
  getCaptchaSiteKey,
  setCaptchaSiteKey,
} from "../../../src/ts/states/captcha";

type Route = { status?: number; body: unknown };

/** The API, by "METHOD /path"; the calls it got. */
function mockApi(routes: Record<string, Route | Route[]>): {
  calls: { key: string; init: RequestInit }[];
} {
  const calls: { key: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const key = `${init.method ?? "GET"} ${url}`;
      calls.push({ key, init });
      const route = routes[key];
      const answer = Array.isArray(route) ? route.shift() : route;
      if (answer === undefined) throw new Error(`unexpected ${key}`);
      return new Response(JSON.stringify(answer.body), {
        status: answer.status ?? 200,
      });
    }),
  );
  return { calls };
}

const session = (profile: { name: string } | null): unknown => ({
  session: {},
  user: { id: "uid", email: "a@b.c", emailVerified: false },
  profile,
  methods: [{ id: "password", email: "a@b.c" }],
});

const signedInUser: AuthUser = {
  uid: "uid",
  email: "a@b.c",
  emailVerified: false,
  methods: [{ id: "password", email: "a@b.c" }],
};

describe("dazi auth provider", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setCaptchaSiteKey(undefined);
  });

  it("takes the captcha's site key from the server", async () => {
    const { calls } = mockApi({
      "GET /api/auth/get-session": { body: null },
      "GET /api/auth/providers": { body: ["password"] },
      "GET /api/auth/captcha": { body: { siteKey: "0xsite" } },
    });
    await createDaziAuthProvider();
    expect(calls.map((it) => it.key)).toContain("GET /api/auth/captcha");
    expect(getCaptchaSiteKey()).toBe("0xsite");
  });

  it("keeps the built in key when the server can't say", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: null },
      "GET /api/auth/providers": { body: ["password"] },
      "GET /api/auth/captcha": { status: 500, body: { message: "down" } },
    });
    const provider = await createDaziAuthProvider();
    // sign in still works
    expect(provider.methods.map((it) => it.id)).toEqual(["password"]);
    expect(getCaptchaSiteKey()).toBe("built-in");
  });

  it("offers the methods the server has keys for", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: null },
      "GET /api/auth/providers": { body: ["password", "google", "wechat"] },
    });
    const provider = await createDaziAuthProvider();
    expect(provider.methods.map((it) => it.id)).toEqual([
      "password",
      "google",
      "wechat",
    ]);
  });

  it("offers nothing when the server can't say (auth then stays off)", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: null },
      "GET /api/auth/providers": { status: 500, body: { message: "down" } },
    });
    expect((await createDaziAuthProvider()).methods).toEqual([]);
  });

  it("reports a signed in user without a username as new", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: session(null) },
      "GET /api/auth/providers": { body: ["password"] },
    });
    const provider = await createDaziAuthProvider();
    const onUserChange = vi.fn();
    await provider.init(onUserChange);
    expect(onUserChange).toHaveBeenCalledWith(signedInUser, {
      isNewUser: true,
    });
    expect(provider.getUser()).toEqual(signedInUser);
    // the cookie is the session: no token
    expect(await provider.getToken()).toBeNull();
  });

  it("reports signed out", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: null },
      "GET /api/auth/providers": { body: ["password"] },
    });
    const provider = await createDaziAuthProvider();
    const onUserChange = vi.fn();
    await provider.init(onUserChange);
    expect(onUserChange).toHaveBeenCalledWith(null);
  });

  it("signs in with a password, with the cookie", async () => {
    const { calls } = mockApi({
      "GET /api/auth/get-session": [
        { body: null },
        { body: session({ name: "name" }) },
      ],
      "GET /api/auth/providers": { body: ["password"] },
      "POST /api/auth/sign-in/email": { body: { token: "t" } },
    });
    const provider = await createDaziAuthProvider();
    await provider.init(vi.fn());
    const result = await provider.signIn({
      method: "password",
      email: "a@b.c",
      password: "pw",
      rememberMe: false,
    });
    expect(result).toEqual({ user: signedInUser, isNewUser: false });
    const signIn = calls.find(
      (it) => it.key === "POST /api/auth/sign-in/email",
    );
    expect(signIn?.init.credentials).toBe("include");
    expect(JSON.parse(signIn?.init.body as string)).toEqual({
      email: "a@b.c",
      password: "pw",
      rememberMe: false,
    });
  });

  it("says why a sign in failed, in Chinese", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: null },
      "GET /api/auth/providers": { body: ["password"] },
      "POST /api/auth/sign-in/email": {
        status: 401,
        body: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid" },
      },
    });
    const provider = await createDaziAuthProvider();
    const signIn = provider.signIn({
      method: "password",
      email: "a@b.c",
      password: "bad",
      rememberMe: true,
    });
    await expect(signIn).rejects.toBeInstanceOf(AuthError);
    await expect(signIn).rejects.toMatchObject({
      code: "invalidCredential",
      message: "邮箱或密码错误",
    });
  });

  it("signs up with the captcha token in a header", async () => {
    const { calls } = mockApi({
      "GET /api/auth/get-session": [{ body: null }, { body: session(null) }],
      "GET /api/auth/providers": { body: ["password"] },
      "POST /api/auth/sign-up/email": { body: { token: "t" } },
    });
    const provider = await createDaziAuthProvider();
    const user = await provider.createUser({
      email: "a@b.c",
      password: "Passw0rd!",
      name: "name",
      captcha: "captcha-token",
    });
    expect(user).toEqual(signedInUser);
    const signUp = calls.find(
      (it) => it.key === "POST /api/auth/sign-up/email",
    );
    const headers = signUp?.init.headers as Record<string, string> | undefined;
    expect(headers?.["x-captcha-response"]).toBe("captcha-token");
  });

  it("maps a used email to emailInUse", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: null },
      "GET /api/auth/providers": { body: ["password"] },
      "POST /api/auth/sign-up/email": {
        status: 422,
        body: { code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" },
      },
    });
    const provider = await createDaziAuthProvider();
    await expect(
      provider.createUser({ email: "a@b.c", password: "p", name: "n" }),
    ).rejects.toMatchObject({ code: "emailInUse" });
  });

  it("sends a third party sign in to the provider's page", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { origin: "https://dazi.win", assign });
    const { calls } = mockApi({
      "GET /api/auth/get-session": { body: null },
      "GET /api/auth/providers": { body: ["password", "google"] },
      "POST /api/auth/sign-in/social": {
        body: { url: "https://accounts.google.com/o/oauth2", redirect: true },
      },
    });
    const provider = await createDaziAuthProvider();
    const signIn = provider.signIn({ method: "google", rememberMe: true });

    await vi.waitFor(() =>
      expect(assign).toHaveBeenCalledWith(
        "https://accounts.google.com/o/oauth2",
      ),
    );
    const request = calls.find(
      (it) => it.key === "POST /api/auth/sign-in/social",
    );
    expect(JSON.parse(request?.init.body as string)).toEqual({
      provider: "google",
      callbackURL: "https://dazi.win/",
      errorCallbackURL: "https://dazi.win/login",
    });
    // the page unloads: the sign in never resolves
    const settled = await Promise.race([
      signIn.then(() => "settled"),
      new Promise((resolve) => setTimeout(() => resolve("pending"), 20)),
    ]);
    expect(settled).toBe("pending");
  });

  it("signs in again with a third party back to the same tab", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", {
      origin: "https://dazi.win",
      pathname: "/account-settings",
      search: "?tab=dangerZone",
      assign,
    });
    const { calls } = mockApi({
      "GET /api/auth/get-session": { body: session({ name: "name" }) },
      "GET /api/auth/providers": { body: ["password", "wechat"] },
      "POST /api/auth/sign-in/social": {
        body: { url: "https://open.weixin.qq.com/connect", redirect: true },
      },
    });
    const provider = await createDaziAuthProvider();
    await provider.init(vi.fn());
    void provider.reauthenticate({ method: "wechat" });

    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    const request = calls.find(
      (it) => it.key === "POST /api/auth/sign-in/social",
    );
    expect(JSON.parse(request?.init.body as string)).toMatchObject({
      provider: "wechat",
      callbackURL: "https://dazi.win/account-settings?tab=dangerZone",
    });
  });

  it("says when an action needs a recent sign in", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: session({ name: "name" }) },
      "GET /api/auth/providers": { body: ["password", "google"] },
      "POST /api/auth/unlink-account": {
        status: 403,
        body: { code: "SESSION_NOT_FRESH", message: "Session is not fresh" },
      },
    });
    const provider = await createDaziAuthProvider();
    await provider.init(vi.fn());
    await expect(provider.removeMethod("google")).rejects.toMatchObject({
      code: "sessionNotFresh",
    });
  });

  it("signs out and reports it", async () => {
    mockApi({
      "GET /api/auth/get-session": { body: session({ name: "name" }) },
      "GET /api/auth/providers": { body: ["password"] },
      "POST /api/auth/sign-out": { body: { success: true } },
    });
    const provider = await createDaziAuthProvider();
    const onUserChange = vi.fn();
    await provider.init(onUserChange);
    await provider.signOut();
    expect(onUserChange).toHaveBeenLastCalledWith(null);
    expect(provider.getUser()).toBeNull();
  });
});
