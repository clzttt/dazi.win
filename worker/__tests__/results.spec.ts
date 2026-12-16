import { beforeEach, describe, expect, it } from "vitest";

import type { Env } from "../api/env";
import { EARLIEST_TIMESTAMP, findImplausibility } from "../api/results";
import { call, makeEnv, signUpWithProfile } from "./harness";

const NOW = Date.now();

/** A finished 30s english test, as the client posts it. */
function completedEvent(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    wpm: 80,
    rawWpm: 82,
    charStats: [200, 2, 0, 0],
    acc: 98,
    mode: "time",
    mode2: "30",
    timestamp: NOW - 1000,
    testDuration: 30,
    consistency: 75,
    keyConsistency: 60,
    chartData: { wpm: [80], burst: [80], err: [0] },
    uid: "client_says",
    restartCount: 2,
    incompleteTestSeconds: 4,
    afkDuration: 1,
    tags: [],
    bailedOut: false,
    blindMode: false,
    lazyMode: false,
    funbox: [],
    language: "english",
    difficulty: "normal",
    numbers: false,
    punctuation: false,
    charTotal: 202,
    hash: "abc123",
    keyOverlap: 0,
    lastKeyToEnd: 0,
    startToFirstKey: 0,
    wpmConsistency: 70,
    stopOnLetter: false,
    incompleteTests: [],
    ...overrides,
  };
}

/** A result kept in a guest's browser (frontend local-results/store.ts). */
function localResult(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    timestamp: NOW - 86_400_000,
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
    ...overrides,
  };
}

type Json = Record<string, unknown>;

async function json(response: Response): Promise<Json> {
  return response.json<Json>();
}

describe("results", () => {
  let env: Env;
  let cookie: string;
  beforeEach(async () => {
    env = makeEnv();
    cookie = await signUpWithProfile(env);
  });

  const save = async (
    overrides: Record<string, unknown> = {},
  ): Promise<Json> => {
    const response = await call(env, "POST", "/api/results", {
      body: JSON.stringify({ result: completedEvent(overrides) }),
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(200);
    return (await json(response))["data"] as Json;
  };

  const get = async (path: string): Promise<Response> =>
    call(env, "GET", path, { headers: { Cookie: cookie } });

  const user = async (): Promise<Json> =>
    (await json(await get("/api/users")))["data"] as Json;

  const timePbs = async (): Promise<Json[]> => {
    const pbs = (await user())["personalBests"] as {
      time: Record<string, Json[]>;
    };
    return pbs.time["30"] ?? [];
  };

  describe("POST /api/results", () => {
    it("saves a result and makes it the first personal best", async () => {
      const saved = await save();
      expect(saved).toMatchObject({ isPb: true, tagPbs: [], xp: 0 });
      expect(saved["insertedId"]).toMatch(/^[a-zA-Z0-9_]+$/);

      const pbs = await timePbs();
      expect(pbs).toEqual([
        {
          acc: 98,
          consistency: 75,
          difficulty: "normal",
          lazyMode: false,
          language: "english",
          punctuation: false,
          numbers: false,
          raw: 82,
          wpm: 80,
          timestamp: NOW - 1000,
        },
      ]);
    });

    it("keeps the best: faster, or as fast and more accurate", async () => {
      await save({ wpm: 80, acc: 95 });
      expect((await save({ wpm: 75, timestamp: NOW - 900 }))["isPb"]).toBe(
        false,
      );
      expect(
        (await save({ wpm: 80, acc: 94, timestamp: NOW - 800 }))["isPb"],
      ).toBe(false);
      expect(
        (await save({ wpm: 80, acc: 97, timestamp: NOW - 700 }))["isPb"],
      ).toBe(true);
      expect(
        (await save({ wpm: 81, acc: 90, rawWpm: 85, timestamp: NOW - 600 }))[
          "isPb"
        ],
      ).toBe(true);

      expect(await timePbs()).toMatchObject([{ wpm: 81, acc: 90 }]);
    });

    it("keeps personal bests apart by settings", async () => {
      await save({ wpm: 90, rawWpm: 92 });
      const other = await save({
        wpm: 50,
        rawWpm: 52,
        punctuation: true,
        timestamp: NOW - 500,
      });
      expect(other["isPb"]).toBe(true);
      expect(await timePbs()).toHaveLength(2);
    });

    it.each([
      ["too fast", { wpm: 351, rawWpm: 360 }],
      [
        "too fast for Chinese",
        { wpm: 150, rawWpm: 151, language: "chinese_simplified" },
      ],
      ["faster than every key", { wpm: 90, rawWpm: 70 }],
      ["from the future", { timestamp: NOW + 3_600_000 }],
      ["days old", { timestamp: NOW - 3 * 86_400_000 }],
      ["not the test's length", { testDuration: 45 }],
      ["away longer than the test", { afkDuration: 40 }],
    ])("flags a result %s: saved, no personal best", async (_, overrides) => {
      const saved = await save(overrides);
      expect(saved["isPb"]).toBe(false);
      expect(await timePbs()).toEqual([]);

      const listed = (await json(await get("/api/results")))["data"] as Json[];
      expect(listed).toHaveLength(1);
    });

    it.each([
      [60, 62],
      // a fast input method on a short test: 750 字/分
      [148, 150],
    ])("takes Chinese speeds within reason: %i", async (wpm, rawWpm) => {
      const saved = await save({
        wpm,
        rawWpm,
        language: "chinese_simplified",
      });
      expect(saved["isPb"]).toBe(true);
    });

    it.each([
      ["a quote", { mode: "quote", mode2: "123" }],
      ["a funbox without pbs", { funbox: ["58008"] }],
      ["bailed out", { bailedOut: true }],
      ["stopped on a letter, with mistakes", { stopOnLetter: true }],
    ])("saves %s without a personal best", async (_, overrides) => {
      expect((await save(overrides))["isPb"]).toBe(false);
      expect(await timePbs()).toEqual([]);
    });

    it("answers a retried save with the same result", async () => {
      const first = await save();
      const again = await save();
      expect(again["insertedId"]).toBe(first["insertedId"]);
      expect(again["isPb"]).toBe(true);
      const listed = (await json(await get("/api/results")))["data"] as Json[];
      expect(listed).toHaveLength(1);
    });

    it("refuses a malformed result", async () => {
      const response = await call(env, "POST", "/api/results", {
        body: JSON.stringify({ result: completedEvent({ acc: "high" }) }),
        headers: { Cookie: cookie },
      });
      expect(response.status).toBe(422);
      expect(await json(response)).toEqual({ message: "成绩数据格式错误" });
    });

    it("needs a signed in user with a username", async () => {
      const response = await call(env, "POST", "/api/results", {
        body: JSON.stringify({ result: completedEvent() }),
      });
      expect(response.status).toBe(401);
    });
  });

  describe("GET /api/results", () => {
    beforeEach(async () => {
      for (let i = 0; i < 5; i++) {
        await save({
          timestamp: NOW - 10_000 + i * 1000,
          wpm: 60 + i,
          rawWpm: 70,
        });
      }
    });

    it("lists the newest first, without charts", async () => {
      const listed = (await json(await get("/api/results")))["data"] as Json[];
      expect(listed.map((it) => it["wpm"])).toEqual([64, 63, 62, 61, 60]);
      expect(listed[0]).not.toHaveProperty("chartData");
      expect(listed[0]).toMatchObject({
        mode: "time",
        mode2: "30",
        charStats: [200, 2, 0, 0],
        keyConsistency: 60,
        restartCount: 2,
        isPb: true,
      });
      expect(listed[0]?.["uid"]).not.toBe("client_says");
    });

    it("pages with limit and offset", async () => {
      const page = (await json(await get("/api/results?limit=2&offset=1")))[
        "data"
      ] as Json[];
      expect(page.map((it) => it["wpm"])).toEqual([63, 62]);
    });

    it("starts at a timestamp", async () => {
      const recent = (
        await json(await get(`/api/results?onOrAfterTimestamp=${NOW - 8000}`))
      )["data"] as Json[];
      expect(recent.map((it) => it["wpm"])).toEqual([64, 63, 62]);
    });

    it("refuses a limit past 1000", async () => {
      expect((await get("/api/results?limit=1001")).status).toBe(422);
    });

    it("gives the last result whole, and one by id", async () => {
      const last = (await json(await get("/api/results/last")))["data"] as Json;
      expect(last).toMatchObject({
        wpm: 64,
        name: "tester",
        chartData: { wpm: [80], burst: [80], err: [0] },
      });
      const byId = (
        await json(await get(`/api/results/id/${String(last["_id"])}`))
      )["data"] as Json;
      expect(byId).toEqual(last);
      expect((await get("/api/results/id/nope")).status).toBe(404);
    });
  });

  describe("GET /api/users", () => {
    it("counts tests and time typing", async () => {
      await save();
      await save({ timestamp: NOW - 500, wpm: 70, restartCount: 0 });
      // 2 finished + 2 restarts; 2 x (30 + 4 abandoned - 1 away)
      expect(await user()).toMatchObject({
        completedTests: 2,
        startedTests: 4,
        timeTyping: 66,
        typingStats: { completedTests: 2, startedTests: 4, timeTyping: 66 },
      });
    });

    it("starts at zero", async () => {
      expect(await user()).toMatchObject({
        completedTests: 0,
        startedTests: 0,
        timeTyping: 0,
      });
    });
  });

  describe("POST /api/results/import", () => {
    const importResults = async (results: unknown[]): Promise<Response> =>
      call(env, "POST", "/api/results/import", {
        body: JSON.stringify({ results }),
        headers: { Cookie: cookie },
      });

    it("imports a guest's results and their personal bests", async () => {
      const response = await importResults([
        localResult({ timestamp: NOW - 3000, wpm: 70 }),
        localResult({ timestamp: NOW - 2000, wpm: 75, rawWpm: 76 }),
        localResult({ timestamp: NOW - 1000, mode: "words", mode2: "25" }),
      ]);
      expect(response.status).toBe(200);
      expect((await json(response))["data"]).toEqual({
        imported: 3,
        duplicates: 0,
        rejected: 0,
      });

      expect(await timePbs()).toMatchObject([{ wpm: 75, raw: 76 }]);
      const pbs = (await user())["personalBests"] as {
        words: Record<string, Json[]>;
      };
      expect(pbs.words["25"]).toHaveLength(1);

      const listed = (await json(await get("/api/results")))["data"] as Json[];
      expect(listed).toHaveLength(3);
      expect(listed.filter((it) => it["isPb"] === true)).toHaveLength(2);
    });

    it("imports nothing twice", async () => {
      const batch = [
        localResult({ timestamp: NOW - 3000 }),
        localResult({ timestamp: NOW - 2000 }),
      ];
      await importResults(batch);
      const again = await importResults([
        ...batch,
        localResult({ timestamp: NOW - 1000 }),
      ]);
      expect((await json(again))["data"]).toEqual({
        imported: 1,
        duplicates: 2,
        rejected: 0,
      });
      const listed = (await json(await get("/api/results")))["data"] as Json[];
      expect(listed).toHaveLength(3);
    });

    it("skips a result saved to the account before", async () => {
      const saved = completedEvent();
      await save();
      const again = await importResults([
        localResult({
          timestamp: saved["timestamp"],
          wpm: saved["wpm"],
          acc: saved["acc"],
        }),
      ]);
      expect((await json(again))["data"]).toMatchObject({
        imported: 0,
        duplicates: 1,
      });
    });

    it("beats a saved personal best only when faster", async () => {
      await save({ wpm: 80 });
      await importResults([localResult({ wpm: 79, rawWpm: 80 })]);
      expect(await timePbs()).toMatchObject([{ wpm: 80 }]);
      await importResults([
        localResult({ timestamp: NOW - 5000, wpm: 85, rawWpm: 86 }),
      ]);
      expect(await timePbs()).toMatchObject([{ wpm: 85 }]);
    });

    it("keeps flagged and ineligible results out of personal bests", async () => {
      const response = await importResults([
        localResult({ timestamp: NOW - 4000, wpm: 400, rawWpm: 400 }),
        localResult({
          timestamp: NOW - 3000,
          wpm: 90,
          rawWpm: 90,
          pbEligible: false,
        }),
        localResult({
          timestamp: NOW - 2000,
          wpm: 95,
          rawWpm: 95,
          funbox: ["58008"],
        }),
        localResult({ timestamp: EARLIEST_TIMESTAMP - 1, wpm: 99, rawWpm: 99 }),
        localResult({ timestamp: NOW - 1000, wpm: 60, rawWpm: 61 }),
      ]);
      expect((await json(response))["data"]).toMatchObject({ imported: 5 });
      expect(await timePbs()).toMatchObject([{ wpm: 60 }]);
    });

    it("skips what isn't a result, and takes the rest", async () => {
      const response = await importResults([
        localResult({ timestamp: NOW - 2000 }),
        { timestamp: "yesterday" },
        localResult({ mode: "marathon" }),
      ]);
      expect((await json(response))["data"]).toEqual({
        imported: 1,
        duplicates: 0,
        rejected: 2,
      });
    });

    it("takes at most 500 at once", async () => {
      const many = Array.from({ length: 501 }, (_, i) =>
        localResult({ timestamp: NOW - 100_000 - i }),
      );
      const response = await importResults(many);
      expect(response.status).toBe(413);
      expect(await json(response)).toEqual({
        message: "每次最多同步 500 条成绩",
      });

      const ok = await importResults(many.slice(0, 500));
      expect((await json(ok))["data"]).toMatchObject({ imported: 500 });
    });

    it("refuses another site", async () => {
      const response = await call(env, "POST", "/api/results/import", {
        body: JSON.stringify({ results: [localResult()] }),
        headers: { Cookie: cookie, Origin: "https://evil.example" },
      });
      expect(response.status).toBe(403);
    });
  });
});

describe("findImplausibility", () => {
  const base = {
    wpm: 80,
    rawWpm: 82,
    acc: 98,
    consistency: 75,
    testDuration: 30,
    timestamp: NOW,
    mode: "time",
    mode2: "30",
    language: "english",
  };
  const check = (overrides: Record<string, unknown>): string | undefined =>
    findImplausibility(
      { ...base, ...overrides },
      { now: NOW, earliest: EARLIEST_TIMESTAMP },
    );

  it("passes an ordinary result", () => {
    expect(check({})).toBeUndefined();
    // a bailed out time test stops early
    expect(check({ testDuration: 12, bailedOut: true })).toBeUndefined();
    // words mode has no set length
    expect(
      check({ mode: "words", mode2: "50", testDuration: 75 }),
    ).toBeUndefined();
  });

  it("names what's off", () => {
    expect(check({ wpm: 351 })).toBe("speed");
    expect(check({ acc: 101 })).toBe("accuracy");
    expect(check({ consistency: -1 })).toBe("consistency");
    expect(check({ testDuration: 0.5, mode: "words" })).toBe("duration");
    expect(check({ timestamp: NOW + 600_000 })).toBe("timestamp");
  });
});
