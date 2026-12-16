/**
 * The worker over an in-memory D1 (./d1.ts), and requests as the site's own
 * page makes them: sign ups, sessions, JSON.
 */
import { expect } from "vitest";

import type { Env } from "../api/env";
import worker from "../index";
import { createTestD1 } from "./d1";

export const SITE = "https://dazi.win";

export function makeEnv(): Env {
  return {
    ASSETS: { fetch: async () => new Response("", { status: 404 }) },
    DB: createTestD1(),
    BETTER_AUTH_SECRET: "test-secret-at-least-32-characters-long",
    BETTER_AUTH_URL: SITE,
  } as unknown as Env;
}

export const ctx = {
  waitUntil: () => undefined,
  passThroughOnException: () => undefined,
} as unknown as ExecutionContext;

/** A request from the site's own page, unless `headers` say otherwise. */
export async function call(
  env: Env,
  method: string,
  path: string,
  options: { body?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  return worker.fetch(
    new Request(`${SITE}${path}`, {
      method,
      body: options.body,
      headers: {
        Origin: SITE,
        "Content-Type": "application/json",
        ...options.headers,
      },
    }),
    env,
    ctx,
  );
}

export const cookiesOf = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

/** Signs up with a password: the session's cookies. */
export async function signUp(
  env: Env,
  email = "tester@example.com",
): Promise<string> {
  const response = await call(env, "POST", "/api/auth/sign-up/email", {
    body: JSON.stringify({ email, password: "Passw0rd!", name: "x" }),
  });
  expect(response.status).toBe(200);
  return cookiesOf(response);
}

/** Signs up and picks a username. */
export async function signUpWithProfile(env: Env): Promise<string> {
  const cookie = await signUp(env);
  const response = await call(env, "POST", "/api/users/signup", {
    body: JSON.stringify({ name: "tester" }),
    headers: { Cookie: cookie },
  });
  expect(response.status).toBe(200);
  return cookie;
}
