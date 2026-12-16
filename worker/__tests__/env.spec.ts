import { describe, expect, it } from "vitest";

import { type Env, getEnabledMethods } from "../api/env";

const env = (vars: Partial<Env>): Env => vars as Env;

const apple = {
  APPLE_CLIENT_ID: "id",
  APPLE_TEAM_ID: "team",
  APPLE_KEY_ID: "key",
  APPLE_PRIVATE_KEY: "pem",
};

describe("getEnabledMethods", () => {
  it("offers only the password without keys", () => {
    expect(getEnabledMethods(env({}))).toEqual(["password"]);
  });

  it("offers a third party only with all of its keys", () => {
    expect(
      getEnabledMethods(
        env({
          GOOGLE_CLIENT_ID: "id",
          GOOGLE_CLIENT_SECRET: "secret",
          ...apple,
          WECHAT_APP_ID: "wx",
          WECHAT_APP_SECRET: "secret",
        }),
      ),
    ).toEqual(["password", "google", "apple", "wechat"]);

    expect(getEnabledMethods(env({ GOOGLE_CLIENT_ID: "id" }))).toEqual([
      "password",
    ]);
    expect(
      getEnabledMethods(env({ ...apple, APPLE_PRIVATE_KEY: undefined })),
    ).toEqual(["password"]);
    expect(getEnabledMethods(env({ WECHAT_APP_ID: "wx" }))).toEqual([
      "password",
    ]);
  });

  it("counts a blank key as unset", () => {
    expect(
      getEnabledMethods(env({ WECHAT_APP_ID: "wx", WECHAT_APP_SECRET: "  " })),
    ).toEqual(["password"]);
  });
});
