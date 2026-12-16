/**
 * Names users give their tags and presets. Upstream takes ASCII only; here
 * Chinese too: letters and digits of any script, `_` or `-` between them.
 * The client checks the same (frontend utils/item-name.ts).
 */
import { ApiError } from "./common";

const ITEM_NAME = /^[\p{L}\p{N}]+(?:[_-][\p{L}\p{N}]+)*$/u;
export const MAX_ITEM_NAME_LENGTH = 16;

/** The name, or a 422 saying what's wrong (`what`: eg. "标签名"). */
export function checkItemName(value: unknown, what: string): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (name.length > MAX_ITEM_NAME_LENGTH || !ITEM_NAME.test(name)) {
    throw new ApiError(
      422,
      `${what}为 1–${MAX_ITEM_NAME_LENGTH} 个字符：中英文或数字，可用 _ 或 - 连接`,
    );
  }
  return name;
}
