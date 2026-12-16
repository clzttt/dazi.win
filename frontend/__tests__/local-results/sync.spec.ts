import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("virtual:env-config", () => ({
  envConfig: { backendUrl: "/api", offline: false },
}));

// the results kept in this browser, set per test
const stored = vi.hoisted(() => ({ results: [] as unknown[] }));
vi.mock("../../src/ts/local-results/store", () => ({
  localResults: () => stored.results,
}));

import {
  countUnsynced,
  getHandledUntil,
  markHandled,
  syncLocalResults,
} from "../../src/ts/local-results/sync";

function results(count: number): { timestamp: number }[] {
  return Array.from({ length: count }, (_, i) => ({ timestamp: i + 1 }));
}

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("local results sync", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    localStorage.clear();
    stored.results = [];
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("sends the results in batches of 500 and adds up the answers", async () => {
    stored.results = results(1203);
    fetchMock.mockImplementation(async (_url, init) => {
      const body = JSON.parse(init?.body as string) as {
        results: unknown[];
      };
      return answer(200, {
        message: "ok",
        data: { imported: body.results.length - 1, duplicates: 1, rejected: 0 },
      });
    });

    expect(await syncLocalResults()).toEqual({
      imported: 1200,
      duplicates: 3,
      rejected: 0,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const sizes = fetchMock.mock.calls.map(
      ([, init]) =>
        (JSON.parse(init?.body as string) as { results: unknown[] }).results
          .length,
    );
    expect(sizes).toEqual([500, 500, 203]);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/results/import");
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
  });

  it("stops at a failed batch with the server's message", async () => {
    stored.results = results(600);
    fetchMock
      .mockResolvedValueOnce(
        answer(200, {
          message: "ok",
          data: { imported: 500, duplicates: 0, rejected: 0 },
        }),
      )
      .mockResolvedValueOnce(answer(401, { message: "请先登录" }));

    await expect(syncLocalResults()).rejects.toThrow("请先登录");
  });

  it("says the status when the answer has no message", async () => {
    stored.results = results(1);
    fetchMock.mockResolvedValueOnce(new Response("oops", { status: 502 }));

    await expect(syncLocalResults()).rejects.toThrow("服务器错误（502）");
  });

  it("offers the results not yet handled, per account", () => {
    stored.results = results(3);
    expect(countUnsynced("a")).toBe(3);

    markHandled("a");
    expect(getHandledUntil("a")).toBe(3);
    expect(countUnsynced("a")).toBe(0);
    expect(countUnsynced("b")).toBe(3);

    // played as a guest again
    stored.results = results(5);
    expect(countUnsynced("a")).toBe(2);
  });

  it("offers new results after the history here was cleared", () => {
    stored.results = results(5);
    markHandled("a");

    // cleared, then two tests as a guest: fewer results than before
    stored.results = [{ timestamp: 10 }, { timestamp: 11 }];
    expect(countUnsynced("a")).toBe(2);
  });

  it("remembers the newest handled result when the history is empty", () => {
    stored.results = results(5);
    markHandled("a");

    stored.results = [];
    markHandled("a");
    expect(getHandledUntil("a")).toBe(5);

    stored.results = results(5);
    expect(countUnsynced("a")).toBe(0);
  });
});
