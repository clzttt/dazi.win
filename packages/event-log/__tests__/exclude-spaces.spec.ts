import type { EventLog, TestEventNoMs } from "@monkeytype/schemas/event-log";
import { describe, expect, it } from "vitest";

import {
  getBurstHistory,
  getChars,
  getResultStats,
  getWordBurst,
  getWordBurstHistory,
  getWpmHistory,
} from "../src/stats";

/**
 * A 3 second time test of `words` (the last without its space), typed
 * without a mistake, one character every `stepMs` from the start; the
 * spaces between words commit them, as the input handler logs them.
 */
function typed(
  words: string[],
  options: { excludeSpaces?: true; stepMs?: number } = {},
): EventLog {
  const stepMs = options.stepMs ?? 300;
  const events: TestEventNoMs[] = [
    { type: "timer", testMs: 0, data: { event: "start", timer: 0, date: 0 } },
  ];
  let ms = 0;
  words.forEach((word, wordIndex) => {
    let value = "";
    // oxlint-disable-next-line no-misused-spread -- code points on purpose
    [...word].forEach((char, charIndex) => {
      ms += stepMs;
      value += char;
      events.push({
        type: "input",
        testMs: ms,
        data: {
          charIndex,
          wordIndex,
          inputValue: value,
          inputType: "insertText",
          data: char,
          correct: true,
          ...(char === " " && { commitsWord: true }),
        },
      });
    });
  });
  for (let second = 1; second <= 3; second++) {
    events.push({
      type: "timer",
      testMs: second * 1000,
      data: { event: "step", timer: second, drift: 0 },
    });
  }
  events.push({
    type: "timer",
    testMs: 3000,
    data: { event: "end", timer: 3, date: 3000 },
  });
  events.sort((a, b) => a.testMs - b.testMs);
  return {
    version: 1,
    context: {
      targetWords: words,
      mode: "time",
      mode2: "3",
      bailedOut: false,
      hasKorean: false,
      ...(options.excludeSpaces && { excludeSpaces: true }),
    },
    events,
  };
}

// three two-character words: 6 characters and 2 spaces in 3 seconds
const CHINESE = ["你好 ", "世界 ", "打字"];

describe("speeds without the spaces between words (Chinese)", () => {
  it("counts the characters typed, not the spaces", () => {
    const chinese = typed(CHINESE, { excludeSpaces: true });
    expect(getChars(chinese)).toEqual({
      allCorrect: 6,
      correctWord: 6,
      incorrect: 0,
      extra: 0,
      missed: 0,
    });
    const stats = getResultStats(chinese);
    // 6 characters in 3 s: 120 字/分 (cpm), 24 wpm (cpm ÷ 5)
    expect(stats.wpm).toBe(24);
    expect(stats.wpm * 5).toBe(120);
    expect(stats.rawWpm).toBe(24);
    expect(stats.charStats).toEqual([6, 0, 0, 0]);
    expect(stats.charTotal).toBe(6);
  });

  it("was 8 characters, a third more, with the spaces", () => {
    const withSpaces = typed(CHINESE);
    expect(getResultStats(withSpaces).wpm).toBe(32);
    expect(getResultStats(withSpaces).charStats).toEqual([8, 0, 0, 0]);
  });

  it("draws the chart the same way", () => {
    const chinese = typed(CHINESE, { excludeSpaces: true });
    // per second: 你好␣ | 世界␣ | 打字 → 2 characters each (120 字/分)
    expect(getBurstHistory(chinese)).toEqual([24, 24, 24]);
    expect(getBurstHistory(typed(CHINESE))).toEqual([36, 36, 24]);
    // the speed so far, at each second: 2, 4, 6 characters
    expect(getWpmHistory(chinese)).toEqual([24, 24, 24]);
  });

  it("counts a word's burst by its characters", () => {
    const chinese = typed(CHINESE, { excludeSpaces: true });
    // 你 at 300 ms, 好 at 600 ms, the space at 900 ms: 2 characters, 0.6 s
    expect(getWordBurst(chinese, 0)).toBe(40);
    expect(getWordBurstHistory(chinese)[0]).toBe(40);
    // with the space (the next word's start, as before): 3 characters
    expect(getWordBurst(typed(CHINESE), 0)).toBe(60);
  });

  it("still counts a space typed in place of a character as a mistake", () => {
    const log = typed(["你好 ", "世界"], { excludeSpaces: true });
    // the second word, committed after 世 by a space instead of 界
    log.events = log.events.filter(
      (e) => !(e.type === "input" && e.data.wordIndex === 1),
    );
    log.events.push(
      {
        type: "input",
        testMs: 1200,
        data: {
          charIndex: 0,
          wordIndex: 1,
          inputValue: "世",
          inputType: "insertText",
          data: "世",
          correct: true,
        },
      },
      {
        type: "input",
        testMs: 1500,
        data: {
          charIndex: 1,
          wordIndex: 1,
          inputValue: "世 ",
          inputType: "insertText",
          data: " ",
          correct: false,
          commitsWord: true,
        },
      },
    );
    log.events.sort((a, b) => a.testMs - b.testMs);
    // 世 right, the space wrong; the wrong word earns no word credit
    expect(getChars(log)).toMatchObject({
      allCorrect: 3,
      correctWord: 2,
      incorrect: 1,
    });
  });
});
