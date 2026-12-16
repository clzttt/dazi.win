import { describe, it, expect, beforeEach } from "vitest";

import { setAutoCpm, speedUnitFor } from "../../src/ts/states/speed-unit";

describe("speedUnitFor", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("is cpm in Chinese, whatever the user's unit", () => {
    expect(speedUnitFor("chinese_simplified", "wpm")).toBe("cpm");
    expect(speedUnitFor("chinese_traditional", "wph")).toBe("cpm");
  });

  it("is the user's unit elsewhere", () => {
    expect(speedUnitFor("english", "wpm")).toBe("wpm");
    expect(speedUnitFor("pinyin", "cps")).toBe("cps");
    expect(speedUnitFor("english", "cpm")).toBe("cpm");
  });

  it("is wpm elsewhere when cpm is only on for Chinese", () => {
    setAutoCpm(true);
    expect(speedUnitFor("english", "cpm")).toBe("wpm");
    expect(speedUnitFor("chinese_simplified", "cpm")).toBe("cpm");
  });
});
