import { describe, expect, it, vi } from "vitest";

import type { Env } from "../api/env";
import worker from "../index";

const SHELL = "<!doctype html><title>app</title>";

/** The static build: `/` is the app shell, nothing else exists. */
function makeEnv(vars: Partial<Env> = {}): Env {
  return {
    ASSETS: {
      fetch: vi.fn(async (input: Request | URL | string) => {
        const url = new URL(input instanceof Request ? input.url : input);
        if (url.pathname === "/") {
          return new Response(SHELL, {
            headers: { "Content-Type": "text/html" },
          });
        }
        return new Response("not found", { status: 404 });
      }),
    },
    DB: {},
    ...vars,
  } as unknown as Env;
}

const ctx = {} as ExecutionContext;

const get = async (
  path: string,
  env: Env,
  init?: RequestInit,
): Promise<Response> =>
  worker.fetch(new Request(`https://dazi.win${path}`, init), env, ctx);

describe("worker", () => {
  it("lists the sign-in methods with keys", async () => {
    const response = await get(
      "/api/auth/providers",
      makeEnv({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(["password", "google"]);
  });

  it.each([
    ["no keys", {}, ""],
    // as deployed before the secret: the site key alone turns nothing on
    ["the site key alone", { TURNSTILE_SITE_KEY: "site" }, ""],
    ["the secret alone", { TURNSTILE_SECRET_KEY: "secret" }, ""],
    [
      "both keys",
      { TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" },
      "site",
    ],
  ])("gives the captcha's site key with %s", async (_, vars, siteKey) => {
    const response = await get("/api/auth/captcha", makeEnv(vars));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ siteKey });
  });

  it("serves the site configuration, sign up on", async () => {
    const response = await get("/api/configuration", makeEnv());
    const body = await response.json<{
      data: { users: { signUp: boolean } };
    }>();
    expect(body.data.users.signUp).toBe(true);
  });

  it("answers unknown API paths with JSON, not the 404 page", async () => {
    const response = await get("/api/nope", makeEnv());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ message: "未找到该接口" });
  });

  it("never redirects an API path (a POST callback keeps its body)", async () => {
    const response = await get("/api/auth/callback/apple/", makeEnv(), {
      method: "POST",
    });
    expect(response.status).not.toBe(301);
  });

  it("answers 503 while accounts aren't configured", async () => {
    const response = await get("/api/users", makeEnv());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: "账号系统尚未配置" });
  });

  it.each([
    ["http://dazi.win/about?x=1", "GET", 301],
    ["http://www.dazi.win/guide/wpm", "GET", 301],
    ["http://dazi.win/api/configuration", "GET", 301],
    // keeps the method and body
    ["http://dazi.win/api/auth/sign-in/email", "POST", 308],
  ])("sends %s (%s) to https", async (address, method, status) => {
    const url = new URL(address);
    const response = await worker.fetch(
      new Request(address, { method }),
      makeEnv(),
      ctx,
    );
    expect(response.status).toBe(status);
    expect(response.headers.get("Location")).toBe(
      `https://dazi.win${url.pathname}${url.search}`,
    );
  });

  it("leaves http on localhost as it is", async () => {
    for (const host of ["localhost:8787", "127.0.0.1:8787"]) {
      const response = await worker.fetch(
        new Request(`http://${host}/`),
        makeEnv(),
        ctx,
      );
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(SHELL);
    }
  });

  it("keeps pages out of other sites' frames", async () => {
    const page = await get("/", makeEnv());
    const missing = await get("/nope", makeEnv());
    for (const response of [page, missing]) {
      expect(response.headers.get("X-Frame-Options")).toBe("DENY");
      expect(response.headers.get("Content-Security-Policy")).toBe(
        "frame-ancestors 'none'",
      );
      expect(response.headers.get("Strict-Transport-Security")).toBe(
        "max-age=31536000; includeSubDomains",
      );
    }
    expect(missing.status).toBe(404);
  });

  it("serves account pages the app shell once accounts are on", async () => {
    const on = await get(
      "/profile/someone",
      makeEnv({ BETTER_AUTH_SECRET: "secret" }),
    );
    expect(on.status).toBe(200);
    expect(await on.text()).toBe(SHELL);
    expect(on.headers.get("X-Robots-Tag")).toBe("noindex");

    // an offline build: still a 404
    const off = await get("/login", makeEnv());
    expect(off.status).toBe(404);
  });
});
