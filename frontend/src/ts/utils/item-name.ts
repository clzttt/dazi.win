import { z } from "zod";
import { tr } from "../i18n";

/**
 * Tag and preset names, as the server takes them (worker/api/names.ts):
 * letters (Chinese too) and digits, `_` or `-` between them, 16 at most.
 * Upstream's schemas take ASCII only.
 */
export const ItemNameSchema = z
  .string()
  .max(16, tr("最多 16 个字符", "16 characters at most"))
  .regex(
    /^[\p{L}\p{N}]+(?:[_-][\p{L}\p{N}]+)*$/u,
    tr(
      "只能用中英文和数字，可用 _ 或 - 连接",
      "Only letters and digits, joined by _ or -",
    ),
  );
