import { beforeEach, describe, expect, it } from "vitest";

import type { Env } from "../api/env";
import { __testing, renderBadge } from "../badge";
import { call, completedEvent, makeEnv, signUpWithProfile } from "./harness";

const { pickBest, formatValue, textWidth } = __testing;

describe("README badges", () => {
  let env: Env;
  let cookie: string;
  beforeEach(async () => {
    env = makeEnv();
    cookie = await signUpWithProfile(env);
  });

  const save = async (overrides: Record<string, unknown>): Promise<void> => {
    const response = await call(env, "POST", "/api/results", {
      body: JSON.stringify({ result: completedEvent(overrides) }),
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(200);
  };

  // no Origin, no cookie: an image request from another site
  const badge = async (path: string): Promise<Response> =>
    call(env, "GET", path, { headers: { Origin: "https://github.com" } });

  it("shows the best timed result, cached for an hour", async () => {
    await save({});
    const response = await badge("/badge/TESTER.svg");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "image/svg+xml; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=3600, s-maxage=3600",
    );
    expect(response.headers.get("Content-Security-Policy")).toContain(
      "default-src 'none'",
    );
    const svg = await response.text();
    expect(svg).toMatch(/^<svg /);
    expect(svg).toContain("80 WPM · 30秒");
    expect(svg).toContain("<title>打字赢: 80 WPM · 30秒</title>");
  });

  it("prefers 60 seconds, takes ?mode2 and ?lang", async () => {
    await save({});
    await save({
      mode2: "60",
      testDuration: 60,
      wpm: 70,
      rawWpm: 71,
      timestamp: Date.now() - 2000,
    });
    await save({
      mode2: "60",
      testDuration: 60,
      wpm: 60,
      rawWpm: 61,
      language: "chinese_simplified",
      timestamp: Date.now() - 3000,
    });
    expect(await (await badge("/badge/tester.svg")).text()).toContain(
      "70 WPM · 60秒",
    );
    expect(await (await badge("/badge/tester.svg?mode2=30")).text()).toContain(
      "80 WPM · 30秒",
    );
    expect(
      await (await badge("/badge/tester.svg?lang=chinese_simplified")).text(),
    ).toContain("300 字/分 · 60秒");
  });

  it("shows a placeholder for unknown, banned and untested users", async () => {
    const unknown = await badge("/badge/nobody.svg");
    expect(unknown.status).toBe(200);
    expect(unknown.headers.get("Cache-Control")).toBe(
      "public, max-age=300, s-maxage=300",
    );
    expect(await unknown.text()).toContain("未找到用户");

    expect(await (await badge("/badge/tester.svg")).text()).toContain(
      "暂无成绩",
    );

    await save({});
    await env.DB.prepare("update users set banned = 1").run();
    expect(await (await badge("/badge/tester.svg")).text()).toContain(
      "未找到用户",
    );
  });

  it("is a 404 for paths that aren't a username", async () => {
    expect((await badge("/badge/not%20a%20name.svg")).status).toBe(404);
    expect((await badge("/badge/tester.png")).status).toBe(404);
  });

  it("is a 404 without the account API", async () => {
    const offline = { ...env, BETTER_AUTH_SECRET: "" } as Env;
    const response = await call(offline, "GET", "/badge/tester.svg");
    expect(response.status).toBe(404);
  });
});

describe("badge rendering", () => {
  it("picks the first duration with a result, fastest there", () => {
    const pbs = [
      { wpm: 90, mode2: "15", language: "english" },
      { wpm: 50, mode2: "30", language: "english" },
      { wpm: 55, mode2: "30", language: "chinese_simplified" },
    ];
    expect(pickBest(pbs, undefined)).toEqual(pbs[2]);
    expect(pickBest(pbs, "15")).toEqual(pbs[0]);
    expect(pickBest(pbs, "60")).toBeUndefined();
  });

  it("counts Chinese in characters", () => {
    expect(
      formatValue({ wpm: 104.3, mode2: "60", language: "chinese_traditional" }),
    ).toBe("522 字/分 · 60秒");
    expect(formatValue({ wpm: 98.6, mode2: "15", language: "english" })).toBe(
      "99 WPM · 15秒",
    );
  });

  it("sizes the badge to its text and escapes it", () => {
    expect(textWidth("打字赢")).toBe(33);
    const svg = renderBadge("<b>&", "#000");
    expect(svg).toContain("&lt;b&gt;&amp;");
    expect(svg).not.toContain("<b>");
  });
});
