import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/ts/test/test-logic", () => ({ restartTest: vi.fn() }));
vi.mock("../../src/ts/test/engine/pace-caret", () => ({}));

import { loadFromLocalStorage } from "../../src/ts/config/lifecycle";
import * as Persistence from "../../src/ts/config/persistence";
import { getConfigSnapshot } from "../../src/ts/config/store";
import { getDefaultConfig } from "../../src/ts/constants/default-config";

const DONE = [
  "daziKeymapDefaultV1",
  "daziQuickRestartTabV1",
  "daziDefaultUiPresetV1",
];

function storeConfig(changes: object): void {
  // through the store: it keeps the value in memory too
  Persistence.configLS.set({ ...getDefaultConfig(), ...changes });
}

describe("config from this browser", () => {
  beforeEach(() => {
    localStorage.clear();
    for (const key of DONE) localStorage.setItem(key, "1");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts with the mini countdown in the main color", async () => {
    localStorage.clear();
    Persistence.configLS.remove();
    await loadFromLocalStorage();
    expect(getConfigSnapshot().timerStyle).toBe("mini");
    expect(getConfigSnapshot().timerColor).toBe("main");
    expect(localStorage.getItem("daziTimerMiniV1")).toBe("1");
  });

  it("turns the timer the old default left off back on, once", async () => {
    const save = vi.spyOn(Persistence, "saveFullConfigToLocalStorage");
    storeConfig({ timerStyle: "off" });
    await loadFromLocalStorage();
    expect(getConfigSnapshot().timerStyle).toBe("mini");
    // this browser's config only: the account's isn't sent
    expect(save).toHaveBeenCalledWith(true);

    // turned off again afterwards: stays off
    storeConfig({ timerStyle: "off" });
    await loadFromLocalStorage();
    expect(getConfigSnapshot().timerStyle).toBe("off");
  });

  it("keeps a timer style the user picked", async () => {
    storeConfig({ timerStyle: "bar" });
    await loadFromLocalStorage();
    expect(getConfigSnapshot().timerStyle).toBe("bar");
  });

  it("keeps mini through the old UI preset migration", async () => {
    localStorage.removeItem("daziDefaultUiPresetV1");
    storeConfig({ timerStyle: "mini" });
    await loadFromLocalStorage();
    expect(getConfigSnapshot().timerStyle).toBe("mini");
  });
});
