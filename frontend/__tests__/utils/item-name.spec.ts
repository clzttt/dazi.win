import { describe, it, expect } from "vitest";

import { ItemNameSchema } from "../../src/ts/utils/item-name";

describe("ItemNameSchema", () => {
  it.each([
    "练习",
    "home_row",
    "左手-练习",
    "a1",
    "一二三四五六七八九十一二三四五六",
  ])("takes %s", (name) => {
    expect(ItemNameSchema.safeParse(name).success).toBe(true);
  });

  it.each([
    ["empty", ""],
    ["a space", "a b"],
    ["a leading separator", "_a"],
    ["two separators", "a__b"],
    ["punctuation", "a!"],
    ["17 characters", "一二三四五六七八九十一二三四五六七"],
  ])("refuses %s", (_, name) => {
    expect(ItemNameSchema.safeParse(name).success).toBe(false);
  });

  it("says what is wrong in Chinese", () => {
    const result = ItemNameSchema.safeParse("a b");
    expect(result.error?.issues[0]?.message).toBe(
      "只能用中英文和数字，可用 _ 或 - 连接",
    );
  });
});
