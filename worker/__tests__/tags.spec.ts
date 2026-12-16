import { beforeEach, describe, expect, it } from "vitest";

import type { Env } from "../api/env";
import { call, completedEvent, makeEnv, signUpWithProfile } from "./harness";

type Json = Record<string, unknown>;

describe("tags", () => {
  let env: Env;
  let alice: string;
  let bob: string;
  beforeEach(async () => {
    env = makeEnv();
    alice = await signUpWithProfile(env);
    bob = await signUpWithProfile(env, "bob@example.com", "bob");
  });

  const send = async (
    as: string,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Response> =>
    call(env, method, path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { Cookie: as },
    });

  const data = async (response: Response): Promise<unknown> =>
    (await response.json<Json>())["data"];

  async function addTag(as: string, tagName: string): Promise<string> {
    const response = await send(as, "POST", "/api/users/tags", { tagName });
    expect(response.status).toBe(200);
    return ((await data(response)) as Json)["_id"] as string;
  }

  const tagsOf = async (as: string): Promise<Json[]> =>
    (await data(await send(as, "GET", "/api/users/tags"))) as Json[];

  async function save(as: string, overrides: Json = {}): Promise<Json> {
    const response = await send(as, "POST", "/api/results", {
      result: completedEvent(overrides),
    });
    expect(response.status).toBe(200);
    return (await data(response)) as Json;
  }

  const resultTags = async (as: string): Promise<unknown[]> =>
    ((await data(await send(as, "GET", "/api/results"))) as Json[]).map(
      (it) => it["tags"],
    );

  it("creates, lists, renames and deletes tags", async () => {
    const response = await send(alice, "POST", "/api/users/tags", {
      tagName: "练习",
    });
    expect(response.status).toBe(200);
    const created = (await data(response)) as Json;
    expect(created).toMatchObject({
      name: "练习",
      personalBests: { time: {}, words: {}, quote: {}, custom: {}, zen: {} },
    });
    const id = created["_id"] as string;

    expect(await tagsOf(alice)).toEqual([created]);
    const user = (await data(await send(alice, "GET", "/api/users"))) as Json;
    expect(user["tags"]).toEqual([created]);

    const renamed = await send(alice, "PATCH", "/api/users/tags", {
      tagId: id,
      newName: "warm-up",
    });
    expect(renamed.status).toBe(200);
    expect((await tagsOf(alice))[0]?.["name"]).toBe("warm-up");

    expect((await send(alice, "DELETE", `/api/users/tags/${id}`)).status).toBe(
      200,
    );
    expect(await tagsOf(alice)).toEqual([]);
  });

  it.each([[""], ["two words"], ["<b>x</b>"], ["a".repeat(17)], ["-lead"]])(
    "refuses the name %j",
    async (tagName) => {
      const response = await send(alice, "POST", "/api/users/tags", {
        tagName,
      });
      expect(response.status).toBe(422);
    },
  );

  it("refuses a name the user has, not one another user has", async () => {
    const first = await addTag(alice, "focus");
    const second = await addTag(alice, "speed");
    expect(
      (await send(alice, "POST", "/api/users/tags", { tagName: "focus" }))
        .status,
    ).toBe(409);
    expect(
      (
        await send(alice, "PATCH", "/api/users/tags", {
          tagId: second,
          newName: "focus",
        })
      ).status,
    ).toBe(409);
    expect(first).not.toBe(second);
    await addTag(bob, "focus");
  });

  it("keeps a user to 10 tags", async () => {
    for (let i = 0; i < 10; i++) {
      await addTag(alice, `t${i}`);
    }
    const response = await send(alice, "POST", "/api/users/tags", {
      tagName: "t10",
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      message: "最多只能创建 10 个标签",
    });
  });

  it("never lets a user change another's tag", async () => {
    const tagId = await addTag(alice, "mine");
    for (const [method, path, body] of [
      ["PATCH", "/api/users/tags", { tagId, newName: "stolen" }],
      ["DELETE", `/api/users/tags/${tagId}`, undefined],
      ["DELETE", `/api/users/tags/${tagId}/personalBest`, undefined],
    ] as const) {
      expect((await send(bob, method, path, body)).status).toBe(404);
    }
    expect(await tagsOf(alice)).toMatchObject([{ _id: tagId, name: "mine" }]);
    expect(await tagsOf(bob)).toEqual([]);
  });

  it("needs a signed in user, and the site's own page to change", async () => {
    expect((await call(env, "GET", "/api/users/tags")).status).toBe(401);
    const response = await call(env, "POST", "/api/users/tags", {
      body: JSON.stringify({ tagName: "x" }),
      headers: { Cookie: alice, Origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
  });

  describe("on results", () => {
    it("links only the user's own tags to a saved result", async () => {
      const own = await addTag(alice, "own");
      const others = await addTag(bob, "others");

      const saved = await save(alice, { tags: [own, others, "missing"] });
      expect(saved["tagPbs"]).toEqual([own]);
      expect(await resultTags(alice)).toEqual([[own]]);
    });

    it("keeps each tag's personal best", async () => {
      const tagId = await addTag(alice, "pb");
      await save(alice, { tags: [tagId] });
      const slower = await save(alice, {
        tags: [tagId],
        wpm: 60,
        rawWpm: 61,
        timestamp: Date.now() - 500,
      });
      expect(slower["tagPbs"]).toEqual([]);

      const [tag] = await tagsOf(alice);
      const pbs = tag?.["personalBests"] as
        | { time: Record<string, Json[]> }
        | undefined;
      expect(pbs?.time["30"]).toMatchObject([
        { wpm: 80, acc: 98, language: "english" },
      ]);

      const cleared = await send(
        alice,
        "DELETE",
        `/api/users/tags/${tagId}/personalBest`,
      );
      expect(cleared.status).toBe(200);
      expect((await tagsOf(alice))[0]?.["personalBests"]).toEqual({
        time: {},
        words: {},
        quote: {},
        custom: {},
        zen: {},
      });
    });

    it("changes a result's tags, with the user's own tags only", async () => {
      const first = await addTag(alice, "first");
      const second = await addTag(alice, "second");
      const others = await addTag(bob, "others");
      const resultId = (await save(alice))["insertedId"] as string;

      const response = await send(alice, "PATCH", "/api/results/tags", {
        resultId,
        tagIds: [first, second],
      });
      expect(response.status).toBe(200);
      expect(await data(response)).toEqual({ tagPbs: [first, second] });
      expect(await resultTags(alice)).toEqual([[first, second]]);

      // another user's tag: refused, nothing changes
      const stolen = await send(alice, "PATCH", "/api/results/tags", {
        resultId,
        tagIds: [first, others],
      });
      expect(stolen.status).toBe(404);
      expect(await resultTags(alice)).toEqual([[first, second]]);

      // another user's result
      const theirs = await send(bob, "PATCH", "/api/results/tags", {
        resultId,
        tagIds: [others],
      });
      expect(theirs.status).toBe(404);

      expect(
        (
          await send(alice, "PATCH", "/api/results/tags", {
            resultId,
            tagIds: [],
          })
        ).status,
      ).toBe(200);
      expect(await resultTags(alice)).toEqual([[]]);
    });

    it("drops a deleted tag from results", async () => {
      const tagId = await addTag(alice, "gone");
      await save(alice, { tags: [tagId] });
      await send(alice, "DELETE", `/api/users/tags/${tagId}`);
      expect(await resultTags(alice)).toEqual([[]]);
    });
  });
});
