import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ offline: false }));
vi.mock("../../src/ts/utils/env", () => ({
  isOfflineMode: () => env.offline,
}));

import { setAuthUser } from "../../src/ts/auth/state";
import { usesLocalResults } from "../../src/ts/local-results/mode";

describe("usesLocalResults", () => {
  afterEach(() => {
    env.offline = false;
    setAuthUser(null);
  });

  it("keeps a guest's results in the browser", () => {
    expect(usesLocalResults()).toBe(true);
  });

  it("saves a signed in user's results to the account", () => {
    setAuthUser({ uid: "u1", email: null, emailVerified: true, methods: [] });
    expect(usesLocalResults()).toBe(false);
  });

  it("keeps every result in the browser without a backend", () => {
    env.offline = true;
    setAuthUser({ uid: "u1", email: null, emailVerified: true, methods: [] });
    expect(usesLocalResults()).toBe(true);
  });
});
