import { beforeEach, describe, expect, it } from "vitest";

import type { Env } from "../api/env";
import { call, completedEvent, makeEnv, signUpWithProfile } from "./harness";

type Json = Record<string, unknown>;

type Seed = {
  wpm: number;
  acc?: number;
  timestamp?: number;
  language?: string;
  mode2?: string;
  /** seconds typed in all */
  seconds?: number;
  /** of which away from the keyboard */
  afkSeconds?: number;
  banned?: boolean;
  premium?: boolean;
  punctuation?: boolean;
  numbers?: boolean;
  difficulty?: string;
  lazyMode?: boolean;
  pbEligible?: boolean;
  flagged?: boolean;
};

const HOUR_MS = 60 * 60 * 1000;
/** When the seeded results were set, unless a test says otherwise. */
const RECENT = Date.now() - HOUR_MS;

/** Both periods' boards follow the same rules, on their own tables. */
describe.each([
  { period: "last7Days", ranksField: "last7DaysLbs" },
  { period: "allTime", ranksField: "allTimeLbs" },
])("$period leaderboards", ({ period, ranksField }) => {
  let env: Env;
  beforeEach(() => {
    env = makeEnv();
  });

  const run = async (query: string, ...values: unknown[]): Promise<void> => {
    await env.DB.prepare(query)
      .bind(...values)
      .run();
  };

  /** A user with one result on a board, straight in the database. */
  async function seed(name: string, result: Seed): Promise<string> {
    const id = `u_${name}`;
    await run(
      "insert into auth_users (id, name, email, created_at, updated_at) values (?, ?, ?, 0, 0)",
      id,
      name,
      `${name}@example.com`,
    );
    await run(
      "insert into users (id, username, banned, created_at) values (?, ?, ?, 0)",
      id,
      name,
      result.banned === true ? 1 : 0,
    );
    // the typing time: a result that can't be on a board (not pb_eligible)
    await run(
      `insert into results (id, user_id, timestamp, mode, mode2, language,
        punctuation, numbers, difficulty, lazy_mode, wpm, raw_wpm, acc,
        consistency, test_duration, data_json)
        values (?, ?, 1, 'time', '60', 'english', 0, 0, 'normal', 0, 1, 1, 100,
        100, ?, ?)`,
      `r_${name}`,
      id,
      result.seconds ?? 60,
      JSON.stringify({ afkDuration: result.afkSeconds ?? 0 }),
    );
    await addResult(id, result);
    if (result.premium === true) {
      await run(
        `insert into subscriptions (id, user_id, provider, provider_sub_id,
          plan, status, updated_at) values (?, ?, 'creem', ?, 'pro', 'active', 0)`,
        `s_${name}`,
        id,
        `sub_${name}`,
      );
    }
    return id;
  }

  /** Another result of a seeded user. It adds no typing time (`seconds` is
   * all of it). A better one that may be a personal best becomes theirs, as
   * when the server saves it. */
  async function addResult(id: string, result: Seed): Promise<void> {
    await run(
      `insert into results (id, user_id, mode, mode2, language, punctuation,
        numbers, difficulty, lazy_mode, wpm, acc, raw_wpm, consistency,
        timestamp, test_duration, pb_eligible, flagged, data_json)
        values (?, ?, 'time', ?, ?, ?, ?, ?, ?, ?, ?, ?, 80, ?, 0, ?, ?, '{}')`,
      crypto.randomUUID(),
      id,
      result.mode2 ?? "15",
      result.language ?? "english",
      result.punctuation === true ? 1 : 0,
      result.numbers === true ? 1 : 0,
      result.difficulty ?? "normal",
      result.lazyMode === true ? 1 : 0,
      result.wpm,
      result.acc ?? 96,
      result.wpm + 2,
      result.timestamp ?? RECENT,
      result.pbEligible === false ? 0 : 1,
      result.flagged === true ? 1 : 0,
    );
    if (result.pbEligible === false || result.flagged === true) return;
    await run(
      `insert into personal_bests (user_id, mode, mode2, language, punctuation,
        numbers, difficulty, lazy_mode, wpm, acc, raw, consistency, timestamp)
        values (?, 'time', ?, ?, ?, ?, ?, ?, ?, ?, ?, 80, ?)
        on conflict do update set wpm = excluded.wpm, acc = excluded.acc,
          raw = excluded.raw, timestamp = excluded.timestamp
        where excluded.wpm > personal_bests.wpm`,
      id,
      result.mode2 ?? "15",
      result.language ?? "english",
      result.punctuation === true ? 1 : 0,
      result.numbers === true ? 1 : 0,
      result.difficulty ?? "normal",
      result.lazyMode === true ? 1 : 0,
      result.wpm,
      result.acc ?? 96,
      result.wpm + 2,
      result.timestamp ?? RECENT,
    );
  }

  /** A user's ranks as their public profile shows them (findRanks). */
  async function profileRanks(name: string): Promise<unknown> {
    const response = await call(env, "GET", `/api/users/${name}/profile`);
    expect(response.status).toBe(200);
    return ((await response.json<Json>())["data"] as Json)[ranksField];
  }

  async function board(
    query: string,
    headers: Record<string, string> = {},
  ): Promise<{ count: number; pageSize: number; entries: Json[] }> {
    const response = await call(
      env,
      "GET",
      `/api/leaderboards?${query}&period=${period}`,
      { headers },
    );
    expect(response.status).toBe(200);
    return (await response.json<Json>())["data"] as {
      count: number;
      pageSize: number;
      entries: Json[];
    };
  }

  const names = (entries: Json[]): unknown[] => entries.map((it) => it["name"]);

  const ENGLISH_15 = "language=english&mode=time&mode2=15";

  it("ranks by speed, then accuracy, then who got there first", async () => {
    await seed("ann", { wpm: 100, acc: 95 });
    await seed("bea", { wpm: 100, acc: 97, timestamp: RECENT + 1 });
    await seed("cid", { wpm: 90, acc: 99 });
    await seed("dee", { wpm: 100, acc: 97, timestamp: RECENT + 2 });

    const { count, pageSize, entries } = await board(ENGLISH_15);
    expect(count).toBe(4);
    expect(pageSize).toBe(50);
    expect(names(entries)).toEqual(["bea", "dee", "ann", "cid"]);
    expect(entries.map((it) => it["rank"])).toEqual([1, 2, 3, 4]);
    expect(entries[0]).toEqual({
      uid: "u_bea",
      name: "bea",
      wpm: 100,
      acc: 97,
      raw: 102,
      consistency: 80,
      timestamp: RECENT + 1,
      rank: 1,
    });
  });

  it("keeps the boards apart, Chinese and pinyin too", async () => {
    await seed("eng", { wpm: 90 });
    await seed("zh", { wpm: 120, language: "chinese_simplified" });
    await seed("py", { wpm: 70, language: "pinyin", mode2: "60" });
    await seed("k1", { wpm: 95, language: "english_1k" });

    expect(names((await board(ENGLISH_15)).entries)).toEqual(["eng"]);
    expect(
      names(
        (await board("language=chinese_simplified&mode=time&mode2=15")).entries,
      ),
    ).toEqual(["zh"]);
    expect(
      names((await board("language=pinyin&mode=time&mode2=60")).entries),
    ).toEqual(["py"]);
    expect((await board("language=pinyin&mode=time&mode2=15")).count).toBe(0);
  });

  it("counts only results with the plain settings", async () => {
    await seed("plain", { wpm: 80 });
    await seed("punct", { wpm: 99, punctuation: true });
    await seed("nums", { wpm: 99, numbers: true });
    await seed("expert", { wpm: 99, difficulty: "expert" });
    await seed("lazy", { wpm: 99, lazyMode: true });
    expect(names((await board(ENGLISH_15)).entries)).toEqual(["plain"]);
  });

  it("leaves out flagged results, and those that can't be a personal best", async () => {
    await seed("ok", { wpm: 80 });
    await seed("flagged", { wpm: 99, flagged: true });
    await seed("funbox", { wpm: 99, pbEligible: false });
    expect(names((await board(ENGLISH_15)).entries)).toEqual(["ok"]);
  });

  const PINYIN_15 = "language=pinyin&mode=time&mode2=15";

  it("takes lazy mode in pinyin only: tones are optional there", async () => {
    await seed("py", { wpm: 60, language: "pinyin", lazyMode: true });
    await seed("zh", {
      wpm: 99,
      language: "chinese_simplified",
      lazyMode: true,
    });
    const pinyin = await board(PINYIN_15);
    expect(names(pinyin.entries)).toEqual(["py"]);
    expect(pinyin.count).toBe(1);
    expect(
      (await board("language=chinese_simplified&mode=time&mode2=15")).count,
    ).toBe(0);
  });

  it("lists a pinyin typist once, with their better result", async () => {
    const id = await seed("py", { wpm: 50, language: "pinyin" });
    await addResult(id, {
      wpm: 70,
      acc: 98,
      language: "pinyin",
      lazyMode: true,
    });

    const pinyin = await board(PINYIN_15);
    expect(pinyin.count).toBe(1);
    expect(pinyin.entries).toHaveLength(1);
    expect(pinyin.entries[0]).toMatchObject({ name: "py", wpm: 70, rank: 1 });
    expect(await profileRanks("py")).toEqual({
      time: { "15": { pinyin: { rank: 1, count: 1 } } },
    });
  });

  it("ranks exact ties the same on the page and in a user's ranks", async () => {
    // same speed, accuracy and time: user id decides, everywhere
    await seed("tie_b", { wpm: 80, acc: 97, timestamp: RECENT });
    await seed("tie_a", { wpm: 80, acc: 97, timestamp: RECENT });

    const { entries } = await board(ENGLISH_15);
    expect(entries.map((it) => [it["name"], it["rank"]])).toEqual([
      ["tie_a", 1],
      ["tie_b", 2],
    ]);
    expect(await profileRanks("tie_a")).toEqual({
      time: { "15": { english: { rank: 1, count: 2 } } },
    });
    expect(await profileRanks("tie_b")).toEqual({
      time: { "15": { english: { rank: 2, count: 2 } } },
    });
  });

  it("leaves out banned users, and users who typed under a minute", async () => {
    await seed("ok", { wpm: 80 });
    await seed("banned", { wpm: 99, banned: true });
    await seed("new", { wpm: 99, seconds: 45 });
    expect(names((await board(ENGLISH_15)).entries)).toEqual(["ok"]);
  });

  it("counts typing time as the profile does: not time away", async () => {
    await seed("ok", { wpm: 80 });
    await seed("idle", { wpm: 99, seconds: 90, afkSeconds: 45 });
    expect(names((await board(ENGLISH_15)).entries)).toEqual(["ok"]);
  });

  it("reads the query as the client sends it: JSON-encoded", async () => {
    await seed("ann", { wpm: 100 });
    // the frontend's ts-rest client (jsonQuery): 15 alone would be a number
    const client = await board(
      "pageSize=50&page=0&mode=time&mode2=%2215%22&language=english",
    );
    expect(names(client.entries)).toEqual(["ann"]);
  });

  it("pages", async () => {
    for (let i = 1; i <= 12; i++) {
      await seed(`p${i}`, { wpm: 200 - i });
    }
    const second = await board(`${ENGLISH_15}&page=1&pageSize=10`);
    expect(second.count).toBe(12);
    expect(second.pageSize).toBe(10);
    expect(names(second.entries)).toEqual(["p11", "p12"]);
    expect(second.entries.map((it) => it["rank"])).toEqual([11, 12]);
  });

  it("marks members", async () => {
    await seed("pro", { wpm: 80, premium: true });
    expect((await board(ENGLISH_15)).entries[0]).toMatchObject({
      isPremium: true,
    });
  });

  it.each([
    ["language=french&mode=time&mode2=15", 404],
    ["language=english&mode=words&mode2=10", 404],
    ["language=english&mode=time&mode2=30", 404],
    [`${ENGLISH_15}&pageSize=5`, 422],
    [`${ENGLISH_15}&page=-1`, 422],
  ])("refuses %s", async (query, status) => {
    const response = await call(env, "GET", `/api/leaderboards?${query}`);
    expect(response.status).toBe(status);
  });

  describe("the signed in user", () => {
    let cookie: string;
    beforeEach(async () => {
      cookie = await signUpWithProfile(env);
    });

    const play = async (overrides: Json): Promise<void> => {
      const response = await call(env, "POST", "/api/results", {
        body: JSON.stringify({ result: completedEvent(overrides) }),
        headers: { Cookie: cookie },
      });
      expect(response.status).toBe(200);
    };

    async function rank(query: string): Promise<Json | null> {
      const response = await call(
        env,
        "GET",
        `/api/leaderboards/rank?${query}&period=${period}`,
        {
          headers: { Cookie: cookie },
        },
      );
      expect(response.status).toBe(200);
      return (await response.json<Json>())["data"] as Json | null;
    }

    it("shows up after playing, with their rank", async () => {
      await seed("fast", { wpm: 150, mode2: "60" });
      await seed("slow", { wpm: 50, mode2: "60" });
      const english60 = "language=english&mode=time&mode2=60";
      expect(await rank(english60)).toBeNull();

      await play({ mode2: "60", testDuration: 60, wpm: 100, rawWpm: 101 });
      expect(names((await board(english60)).entries)).toEqual([
        "fast",
        "tester",
        "slow",
      ]);
      // as the frontend asks (jsonQuery)
      expect(
        await rank("mode=time&mode2=%2260%22&language=english"),
      ).toMatchObject({
        name: "tester",
        wpm: 100,
        rank: 2,
        count: 3,
      });

      // a Chinese test: on the Chinese board (typed a minute already)
      await play({
        mode2: "15",
        testDuration: 15,
        language: "chinese_simplified",
        wpm: 40,
        rawWpm: 41,
        timestamp: Date.now() - 500,
      });
      expect(
        await rank("language=chinese_simplified&mode=time&mode2=15"),
      ).toMatchObject({ rank: 1, count: 1 });

      const user = (
        await (
          await call(env, "GET", "/api/users", { headers: { Cookie: cookie } })
        ).json<Json>()
      )["data"] as Json;
      expect(user[ranksField]).toEqual({
        time: {
          "60": { english: { rank: 2, count: 3 } },
          "15": { chinese_simplified: { rank: 1, count: 1 } },
        },
      });
    });

    it("never gets on with a flagged result", async () => {
      await play({ mode2: "60", testDuration: 60, wpm: 400, rawWpm: 401 });
      expect(await rank("language=english&mode=time&mode2=60")).toBeNull();
    });

    it("needs to be signed in for a rank", async () => {
      const response = await call(
        env,
        "GET",
        "/api/leaderboards/rank?language=english&mode=time&mode2=60",
      );
      expect(response.status).toBe(401);
    });
  });
});

describe("the two periods", () => {
  const ENGLISH_15 = "language=english&mode=time&mode2=15";
  let env: Env;
  let cookie: string;
  beforeEach(async () => {
    env = makeEnv();
    cookie = await signUpWithProfile(env);
  });

  const DAY = 24 * HOUR_MS;

  /** Imports results of the signed in user: any age, unlike a saved test. */
  async function importResults(
    results: { wpm: number; age: number }[],
  ): Promise<void> {
    const response = await call(env, "POST", "/api/results/import", {
      headers: { Cookie: cookie },
      body: JSON.stringify({
        results: results.map(({ wpm, age }) => ({
          timestamp: Date.now() - age,
          mode: "time",
          mode2: "15",
          language: "english",
          punctuation: false,
          numbers: false,
          difficulty: "normal",
          lazyMode: false,
          funbox: [],
          wpm,
          rawWpm: wpm + 1,
          acc: 97,
          consistency: 80,
          testDuration: 15,
          charStats: [100, 0, 0, 0],
          pbEligible: true,
        })),
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      data: { imported: results.length },
    });
  }

  async function speeds(query: string): Promise<unknown[]> {
    const response = await call(
      env,
      "GET",
      `/api/leaderboards?${ENGLISH_15}${query}`,
    );
    expect(response.status).toBe(200);
    const { data } = await response.json<{ data: { entries: Json[] } }>();
    return data.entries.map((it) => it["wpm"]);
  }

  it("ranks this week's best on one, the personal best on the other", async () => {
    await importResults([
      { wpm: 120, age: 30 * DAY },
      { wpm: 90, age: 2 * DAY },
      { wpm: 95, age: DAY },
      { wpm: 80, age: 0 },
    ]);
    expect(await speeds("&period=last7Days")).toEqual([95]);
    expect(await speeds("&period=allTime")).toEqual([120]);
    // as upstream's clients ask
    expect(await speeds("")).toEqual([120]);
  });

  it("drops results over 7 days old from the 7 day board only", async () => {
    await importResults([
      { wpm: 100, age: 7 * DAY + 1000 },
      { wpm: 90, age: 8 * DAY },
      { wpm: 80, age: 9 * DAY },
      { wpm: 70, age: 10 * DAY },
    ]);
    expect(await speeds("&period=last7Days")).toEqual([]);
    expect(await speeds("&period=allTime")).toEqual([100]);

    await importResults([{ wpm: 60, age: 7 * DAY - 60_000 }]);
    expect(await speeds("&period=last7Days")).toEqual([60]);

    const profile = await call(env, "GET", "/api/users/tester/profile");
    expect(await profile.json()).toMatchObject({
      data: {
        last7DaysLbs: { time: { "15": { english: { rank: 1, count: 1 } } } },
        allTimeLbs: { time: { "15": { english: { rank: 1, count: 1 } } } },
      },
    });
  });

  it("refuses an unknown period", async () => {
    const response = await call(
      env,
      "GET",
      `/api/leaderboards?${ENGLISH_15}&period=last30Days`,
    );
    expect(response.status).toBe(404);
  });
});
