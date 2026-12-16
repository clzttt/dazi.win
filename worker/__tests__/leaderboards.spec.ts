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
};

describe("leaderboards", () => {
  let env: Env;
  beforeEach(() => {
    env = makeEnv();
  });

  const run = async (query: string, ...values: unknown[]): Promise<void> => {
    await env.DB.prepare(query)
      .bind(...values)
      .run();
  };

  /** A user with one personal best, straight in the database. */
  async function seed(name: string, pb: Seed): Promise<string> {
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
      pb.banned === true ? 1 : 0,
    );
    await run(
      `insert into results (id, user_id, timestamp, mode, mode2, language,
        punctuation, numbers, difficulty, lazy_mode, wpm, raw_wpm, acc,
        consistency, test_duration, data_json)
        values (?, ?, 1, 'time', '60', 'english', 0, 0, 'normal', 0, 1, 1, 100,
        100, ?, ?)`,
      `r_${name}`,
      id,
      pb.seconds ?? 60,
      JSON.stringify({ afkDuration: pb.afkSeconds ?? 0 }),
    );
    await addPb(id, pb);
    if (pb.premium === true) {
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

  /** Another personal best of a seeded user (another setting). */
  async function addPb(id: string, pb: Seed): Promise<void> {
    await run(
      `insert into personal_bests (user_id, mode, mode2, language, punctuation,
        numbers, difficulty, lazy_mode, wpm, acc, raw, consistency, timestamp)
        values (?, 'time', ?, ?, ?, ?, ?, ?, ?, ?, ?, 80, ?)`,
      id,
      pb.mode2 ?? "15",
      pb.language ?? "english",
      pb.punctuation === true ? 1 : 0,
      pb.numbers === true ? 1 : 0,
      pb.difficulty ?? "normal",
      pb.lazyMode === true ? 1 : 0,
      pb.wpm,
      pb.acc ?? 96,
      pb.wpm + 2,
      pb.timestamp ?? 1_700_000_000_000,
    );
  }

  /** A user's ranks as their public profile shows them (findRanks). */
  async function profileRanks(name: string): Promise<unknown> {
    const response = await call(env, "GET", `/api/users/${name}/profile`);
    expect(response.status).toBe(200);
    return ((await response.json<Json>())["data"] as Json)["allTimeLbs"];
  }

  async function board(
    query: string,
    headers: Record<string, string> = {},
  ): Promise<{ count: number; pageSize: number; entries: Json[] }> {
    const response = await call(env, "GET", `/api/leaderboards?${query}`, {
      headers,
    });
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
    await seed("bea", { wpm: 100, acc: 97, timestamp: 1 });
    await seed("cid", { wpm: 90, acc: 99 });
    await seed("dee", { wpm: 100, acc: 97, timestamp: 2 });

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
      timestamp: 1,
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

  it("counts only personal bests with the plain settings", async () => {
    await seed("plain", { wpm: 80 });
    await seed("punct", { wpm: 99, punctuation: true });
    await seed("nums", { wpm: 99, numbers: true });
    await seed("expert", { wpm: 99, difficulty: "expert" });
    await seed("lazy", { wpm: 99, lazyMode: true });
    expect(names((await board(ENGLISH_15)).entries)).toEqual(["plain"]);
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

  it("lists a pinyin typist once, with their better personal best", async () => {
    const id = await seed("py", { wpm: 50, language: "pinyin" });
    await addPb(id, { wpm: 70, acc: 98, language: "pinyin", lazyMode: true });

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
    await seed("tie_b", { wpm: 80, acc: 97, timestamp: 5 });
    await seed("tie_a", { wpm: 80, acc: 97, timestamp: 5 });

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
        `/api/leaderboards/rank?${query}`,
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
      expect(user["allTimeLbs"]).toEqual({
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
