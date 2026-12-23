import { PersonalBest } from "@monkeytype/schemas/shared";
import { describe, expect, it } from "vitest";

import { __testing } from "../../../../src/ts/components/pages/profile/ShareCard";

const pb = (wpm: number): PersonalBest => ({
  wpm,
  acc: 97,
  raw: wpm,
  consistency: 80,
  difficulty: "normal",
  language: "english",
  timestamp: 0,
});

describe("ShareCard", () => {
  it("picks 60 seconds first, and the fastest there", () => {
    expect(
      __testing.pickBest({ "15": [pb(150)], "60": [pb(80), pb(95), pb(90)] }),
    ).toEqual({ pb: pb(95), mode2: "60" });
  });

  it("falls back to the other durations, and to nothing", () => {
    expect(__testing.pickBest({ "15": [pb(100)], "120": [pb(70)] })).toEqual({
      pb: pb(100),
      mode2: "15",
    });
    expect(__testing.pickBest({ "60": [] })).toBeUndefined();
  });
});
