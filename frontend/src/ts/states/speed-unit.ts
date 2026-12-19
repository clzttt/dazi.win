import type { TypingSpeedUnit } from "@monkeytype/schemas/configs";
import { z } from "zod";
import { LocalStorageWithSchema } from "../utils/local-storage-with-schema";
import { tr } from "../i18n";

/**
 * Chinese is typed in characters: wpm (chars / 5 per minute) reads five times
 * too low for it, so switching to chinese switches wpm to cpm (字/分), and
 * switching away undoes that, unless the user changed the unit in between.
 */
const autoCpmLS = new LocalStorageWithSchema({
  key: "autoCpmForChinese",
  schema: z.boolean(),
  fallback: false,
});

/** The unit as shown: cpm in Chinese (字/分), the others as they are. */
export function speedUnitLabel(unit: string): string {
  return unit === "cpm" ? tr("字/分", "cpm") : unit;
}

export function prefersCpm(language: string): boolean {
  return language.startsWith("chinese_");
}

export function getAutoCpm(): boolean {
  return autoCpmLS.get();
}

export function setAutoCpm(value: boolean): void {
  autoCpmLS.set(value);
}

/**
 * The unit for speeds in `language` (a leaderboard's): cpm in Chinese, else
 * the user's own: wpm when cpm is only on because they type Chinese now.
 */
export function speedUnitFor(
  language: string,
  unit: TypingSpeedUnit,
): TypingSpeedUnit {
  if (prefersCpm(language)) return "cpm";
  if (unit === "cpm" && getAutoCpm()) return "wpm";
  return unit;
}
