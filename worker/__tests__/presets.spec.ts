import { beforeEach, describe, expect, it } from "vitest";

import type { Env } from "../api/env";
import { call, makeEnv, signUpWithProfile } from "./harness";

type Json = Record<string, unknown>;

describe("presets", () => {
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

  const presetsOf = async (as: string): Promise<Json[]> =>
    (await (await send(as, "GET", "/api/presets")).json<Json>())[
      "data"
    ] as Json[];

  async function add(as: string, body: Json): Promise<string> {
    const response = await send(as, "POST", "/api/presets", body);
    expect(response.status).toBe(200);
    return ((await response.json<Json>())["data"] as Json)[
      "presetId"
    ] as string;
  }

  it("saves, lists, edits and deletes presets", async () => {
    const id = await add(alice, {
      name: "中文练习",
      config: { punctuation: true, language: "chinese_simplified" },
    });
    expect(await presetsOf(alice)).toEqual([
      {
        _id: id,
        name: "中文练习",
        config: { punctuation: true, language: "chinese_simplified" },
      },
    ]);

    // renamed only: the settings stay
    expect(
      (await send(alice, "PATCH", "/api/presets", { _id: id, name: "renamed" }))
        .status,
    ).toBe(200);
    expect((await presetsOf(alice))[0]).toMatchObject({
      name: "renamed",
      config: { punctuation: true },
    });

    // a partial preset: some groups of settings
    const edited = await send(alice, "PATCH", "/api/presets", {
      _id: id,
      name: "renamed",
      config: { numbers: true },
      settingGroups: ["test"],
    });
    expect(edited.status).toBe(200);
    expect((await presetsOf(alice))[0]).toEqual({
      _id: id,
      name: "renamed",
      config: { numbers: true },
      settingGroups: ["test"],
    });

    expect((await send(alice, "DELETE", `/api/presets/${id}`)).status).toBe(
      200,
    );
    expect(await presetsOf(alice)).toEqual([]);
  });

  it("refuses a bad name or settings", async () => {
    for (const body of [
      { name: "a b", config: {} },
      { name: "x".repeat(17), config: {} },
      { name: "ok", config: { punctuation: "yes" } },
      { name: "ok", config: {}, settingGroups: ["nope"] },
      { name: "ok", config: {}, extra: 1 },
    ]) {
      expect((await send(alice, "POST", "/api/presets", body)).status).toBe(
        422,
      );
    }
    expect(await presetsOf(alice)).toEqual([]);
  });

  it("refuses more than 64 KiB of settings", async () => {
    const response = await send(alice, "POST", "/api/presets", {
      name: "big",
      config: { customBackground: "x".repeat(70 * 1024) },
    });
    expect(response.status).toBe(413);
  });

  it("keeps a user to 10 presets", async () => {
    for (let i = 0; i < 10; i++) {
      await add(alice, { name: `p${i}`, config: {} });
    }
    const response = await send(alice, "POST", "/api/presets", {
      name: "p10",
      config: {},
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      message: "最多只能保存 10 个预设",
    });
  });

  it("never lets a user see or change another's preset", async () => {
    const id = await add(alice, { name: "mine", config: { numbers: true } });
    expect(await presetsOf(bob)).toEqual([]);
    expect(
      (
        await send(bob, "PATCH", "/api/presets", {
          _id: id,
          name: "stolen",
          config: { numbers: false },
        })
      ).status,
    ).toBe(404);
    expect((await send(bob, "DELETE", `/api/presets/${id}`)).status).toBe(404);
    expect(await presetsOf(alice)).toMatchObject([
      { _id: id, name: "mine", config: { numbers: true } },
    ]);
  });

  it("needs a signed in user, and the site's own page to change", async () => {
    expect((await call(env, "GET", "/api/presets")).status).toBe(401);
    const response = await call(env, "POST", "/api/presets", {
      body: JSON.stringify({ name: "x", config: {} }),
      headers: { Cookie: alice, Origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
  });
});
