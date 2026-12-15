import { beforeEach, describe, expect, it, vi } from "vitest";

// no IndexedDB in the test dom: keep the store's db in memory
const saved = vi.hoisted(() => new Map<number, unknown>());
vi.mock("idb", () => ({
  openDB: vi.fn(async () => ({
    getAll: async () => [...saved.values()],
    put: async (_store: string, value: { timestamp: number }) => {
      saved.set(value.timestamp, value);
    },
    clear: async () => saved.clear(),
    transaction: () => ({
      store: {
        put: async (value: { timestamp: number }) => {
          saved.set(value.timestamp, value);
        },
      },
      done: Promise.resolve(),
    }),
  })),
}));

import {
  addLocalResult,
  clearLocalResults,
  exportLocalResults,
  getLocalAverage10,
  getLocalBest,
  importLocalResults,
  LocalResult,
  localResults,
} from "../../src/ts/local-results/store";

const filter = {
  mode: "time",
  mode2: "30",
  language: "english",
  punctuation: false,
  numbers: false,
  difficulty: "normal",
  lazyMode: false,
};

function result(overrides: Partial<LocalResult>): LocalResult {
  return {
    timestamp: 1,
    ...filter,
    funbox: [],
    wpm: 50,
    rawWpm: 55,
    acc: 95,
    consistency: 80,
    testDuration: 30,
    charStats: [100, 2, 0, 0],
    pbEligible: true,
    ...overrides,
  };
}

describe("local results", () => {
  beforeEach(async () => {
    await clearLocalResults();
  });

  it("finds the best eligible result for the settings", async () => {
    await addLocalResult(result({ timestamp: 1, wpm: 60 }));
    await addLocalResult(result({ timestamp: 2, wpm: 90, pbEligible: false }));
    await addLocalResult(result({ timestamp: 3, wpm: 70 }));
    await addLocalResult(result({ timestamp: 4, wpm: 120, mode2: "60" }));

    expect(getLocalBest(filter)?.wpm).toBe(70);
    expect(getLocalBest({ ...filter, language: "german" })).toBeUndefined();
  });

  it("averages the last 10 results with the settings", async () => {
    for (let i = 1; i <= 12; i++) {
      await addLocalResult(result({ timestamp: i, wpm: i * 10, acc: 90 }));
    }
    // results 3..12
    expect(getLocalAverage10(filter)).toEqual({ wpm: 75, acc: 90 });
    expect(getLocalAverage10({ ...filter, mode: "words" })).toBeUndefined();
  });

  it("imports an export once", async () => {
    await addLocalResult(result({ timestamp: 1 }));
    await addLocalResult(result({ timestamp: 2 }));
    const backup = exportLocalResults();

    await clearLocalResults();
    await addLocalResult(result({ timestamp: 2 }));

    expect(await importLocalResults(backup)).toBe(1);
    expect(await importLocalResults(backup)).toBe(0);
    expect(localResults().map((r) => r.timestamp)).toEqual([1, 2]);
  });

  it("rejects files that aren't a backup", async () => {
    await expect(importLocalResults('{"results": []}')).rejects.toThrow();
  });
});
