import { describe, expect, it } from "vitest";

import { __testing } from "../../../../../src/ts/components/pages/test/result/ResultSecondaryStats";
import type { ResultDetails } from "../../../../../src/ts/states/result";
import type { CompletedResult } from "../../../../../src/ts/states/test";
import { INVALID_REASONS } from "../../../../../src/ts/test/engine/result-data";

const { getOther } = __testing;

const details = (changes: Partial<ResultDetails> = {}): ResultDetails => ({
  difficultyFailed: false,
  failReason: "",
  afkDetected: false,
  isRepeated: false,
  tooShort: false,
  invalid: false,
  stopOnError: "off",
  deleteOnError: "off",
  quote: null,
  ...changes,
});

const result = (changes: object = {}): CompletedResult =>
  ({
    mode: "time",
    mode2: "60",
    wpm: 60,
    rawWpm: 62,
    acc: 98,
    bailedOut: false,
    ...changes,
  }) as unknown as CompletedResult;

describe("the result's other notes", () => {
  it("says why a result is invalid, in Chinese", () => {
    expect(
      getOther(
        result({ acc: 60 }),
        details({ invalid: true, afkDetected: true }),
      ),
    ).toEqual(["检测到挂机", "无效（准确率过低）"]);
    expect(
      getOther(
        result({ wpm: 400, rawWpm: 400, acc: 50 }),
        details({ invalid: true }),
      ),
    ).toEqual(["无效（速度超出范围、原始速度超出范围、准确率过低）"]);
    expect(getOther(result(), details({ invalid: true }))).toEqual(["无效"]);
  });

  it("notes a repeat, a bail out and a short test in Chinese", () => {
    expect(
      getOther(
        result({ bailedOut: true }),
        details({ isRepeated: true, tooShort: true }),
      ),
    ).toEqual(["重复测试", "已放弃", "时间过短"]);
  });

  it("has every invalid reason in Chinese", () => {
    for (const reason of Object.values(INVALID_REASONS)) {
      expect(reason).not.toMatch(/[a-z]{2}/i);
    }
  });
});
