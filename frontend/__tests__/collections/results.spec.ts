import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/ts/ape", () => ({
  default: { results: { get: vi.fn() } },
}));
vi.mock("../../src/ts/ape/server-configuration", () => ({
  get: () => ({
    results: { limits: { regularUser: 1000, premiumUser: 10000 } },
  }),
}));
vi.mock("../../src/ts/queries/user", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/ts/queries/user")>();
  return { ...actual, getUserData: vi.fn(actual.getUserData) };
});

import Ape from "../../src/ts/ape";
import { getUserData } from "../../src/ts/queries/user";
import {
  getLastResult,
  waitForResultsReady,
} from "../../src/ts/collections/results";
import { setTestUserId } from "../__harness__/auth-user";

/** Lets a queued effect update run (a set signal flushes on the next turn). */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Polls until the predicate holds; fetches settle across microtask turns. */
async function waitFor(predicate: () => boolean, what: string): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 2_000) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function mockResults(ids: { _id: string; timestamp: number }[]): void {
  vi.mocked(Ape.results.get).mockResolvedValue({
    status: 200,
    body: {
      message: "",
      data: ids.map((it) => ({
        ...it,
        wpm: 100,
        rawWpm: 100,
        acc: 100,
        consistency: 100,
        testDuration: 15,
        mode: "time",
        mode2: "15",
        charStats: [0, 0, 0, 0],
      })),
    },
  } as never);
}

describe("results collection: last result", () => {
  beforeEach(async () => {
    setTestUserId(null);
    await flush();
  });

  it("is cleared on sign out, so the next user gets their own", async () => {
    mockResults([
      { _id: "a-old", timestamp: 1 },
      { _id: "a-new", timestamp: 2 },
    ]);
    setTestUserId("userA");
    // the account route's loader starts the download the same way
    await waitForResultsReady();
    await waitFor(() => getLastResult() !== undefined, "user A's results");
    expect(getLastResult()?._id).toBe("a-new");

    setTestUserId(null);
    await flush();
    expect(getLastResult()).toBeUndefined();

    mockResults([{ _id: "b-only", timestamp: 3 }]);
    setTestUserId("userB");
    await waitForResultsReady();
    await waitFor(() => getLastResult() !== undefined, "user B's results");
    expect(getLastResult()?._id).toBe("b-only");
  });
});

describe("results collection: history", () => {
  beforeEach(async () => {
    setTestUserId(null);
    await flush();
    vi.mocked(Ape.results.get).mockReset();
  });

  /** A page of `count` results from the newest, `offset` down. */
  function page(offset: number, count: number): unknown {
    return {
      status: 200,
      body: {
        message: "",
        data: Array.from({ length: count }, (_, i) => ({
          _id: `r${offset + i}`,
          timestamp: 100_000 - offset - i,
          wpm: 100,
          rawWpm: 100,
          acc: 100,
          consistency: 100,
          testDuration: 15,
          mode: "time",
          mode2: "15",
          charStats: [0, 0, 0, 0],
        })),
      },
    };
  }

  it("reads a Pro account's history a page at a time", async () => {
    vi.mocked(getUserData).mockReturnValue({ isPremium: true } as never);
    vi.mocked(Ape.results.get)
      .mockResolvedValueOnce(page(0, 1000) as never)
      .mockResolvedValueOnce(page(1000, 1000) as never)
      .mockResolvedValueOnce(page(2000, 5) as never);
    setTestUserId("pro");
    await waitForResultsReady();
    expect(vi.mocked(Ape.results.get).mock.calls.map((it) => it[0])).toEqual([
      { query: { offset: 0, limit: 1000 } },
      { query: { offset: 1000, limit: 1000 } },
      { query: { offset: 2000, limit: 1000 } },
    ]);
    expect(getLastResult()?._id).toBe("r0");
  });

  it("stops at 1000 results without Pro", async () => {
    vi.mocked(getUserData).mockReturnValue({ isPremium: false } as never);
    vi.mocked(Ape.results.get).mockResolvedValue(page(0, 1000) as never);
    setTestUserId("free");
    await waitForResultsReady();
    expect(Ape.results.get).toHaveBeenCalledTimes(1);
  });
});
