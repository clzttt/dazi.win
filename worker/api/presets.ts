/**
 * Settings presets (@monkeytype/contracts presets paths, /api/presets): a
 * name and a set of settings, the whole config or some groups of it. Each
 * query is scoped to the signed in user: another's preset is "not found".
 */
import { PresetSchema } from "@monkeytype/schemas/presets";
import { and, asc, count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import * as schema from "../db/schema";
import { checkItemName } from "./names";
import {
  type AppEnv,
  ApiError,
  getMembership,
  readJson,
  requireProfile,
} from "./common";

/** The most presets a user keeps: a member gets more. */
export const MAX_PRESETS = { regular: 10, pro: 50 } as const;
/** A preset's settings, as JSON. */
export const MAX_PRESET_CONFIG_BYTES = 64 * 1024;

type PresetRow = typeof schema.presets.$inferSelect;

// the contract's, with names in Chinese too (names.ts)
const AddPresetSchema = z
  .object({
    name: z.unknown(),
    settingGroups: PresetSchema.shape.settingGroups,
    config: PresetSchema.shape.config,
  })
  .strict();
const EditPresetSchema = AddPresetSchema.partial({
  config: true,
  settingGroups: true,
}).extend({ _id: z.string().min(1) });

function toPreset(row: PresetRow): Record<string, unknown> {
  const settingGroups =
    row.settingGroupsJson === null
      ? undefined
      : (JSON.parse(row.settingGroupsJson) as unknown);
  return {
    _id: row.id,
    name: row.name,
    config: JSON.parse(row.configJson) as unknown,
    ...(settingGroups === undefined ? {} : { settingGroups }),
  };
}

function toConfigJson(config: unknown): string {
  const json = JSON.stringify(config);
  if (new TextEncoder().encode(json).byteLength > MAX_PRESET_CONFIG_BYTES) {
    throw new ApiError(413, "预设内容过大");
  }
  return json;
}

const toSettingGroupsJson = (
  groups: unknown[] | null | undefined,
): string | null =>
  groups === null || groups === undefined ? null : JSON.stringify(groups);

function notFound(): never {
  throw new ApiError(404, "预设不存在");
}

export const presetsRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const rows = await db
      .select()
      .from(schema.presets)
      .where(eq(schema.presets.userId, user.id))
      .orderBy(asc(schema.presets.createdAt));
    return c.json({ message: "Presets retrieved", data: rows.map(toPreset) });
  })
  .post("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const parsed = AddPresetSchema.safeParse(await readJson(c));
    if (!parsed.success) throw new ApiError(422, "预设数据格式错误");
    const name = checkItemName(parsed.data.name, "预设名");
    const configJson = toConfigJson(parsed.data.config);
    const [membership, existing] = await Promise.all([
      getMembership(db, user.id),
      db
        .select({ count: count() })
        .from(schema.presets)
        .where(eq(schema.presets.userId, user.id))
        .get(),
    ]);
    const max = membership.isPro ? MAX_PRESETS.pro : MAX_PRESETS.regular;
    if ((existing?.count ?? 0) >= max) {
      throw new ApiError(409, `最多只能保存 ${max} 个预设`);
    }
    const presetId = crypto.randomUUID().replaceAll("-", "");
    await db.insert(schema.presets).values({
      id: presetId,
      userId: user.id,
      name,
      configJson,
      settingGroupsJson: toSettingGroupsJson(parsed.data.settingGroups),
    });
    return c.json({ message: "Preset created", data: { presetId } });
  })
  .patch("/", async (c) => {
    const { user, db } = await requireProfile(c);
    const parsed = EditPresetSchema.safeParse(await readJson(c));
    if (!parsed.success) throw new ApiError(422, "预设数据格式错误");
    const { _id, config, settingGroups } = parsed.data;
    const name = checkItemName(parsed.data.name, "预设名");
    // as upstream: without settings, only renamed
    const withConfig = config !== undefined && Object.keys(config).length > 0;
    const updated = await db
      .update(schema.presets)
      .set(
        withConfig
          ? {
              name,
              configJson: toConfigJson(config),
              settingGroupsJson: toSettingGroupsJson(settingGroups),
              updatedAt: new Date(),
            }
          : { name, updatedAt: new Date() },
      )
      .where(
        and(eq(schema.presets.id, _id), eq(schema.presets.userId, user.id)),
      )
      .returning({ id: schema.presets.id });
    if (updated.length === 0) notFound();
    return c.json({ message: "Preset updated", data: null });
  })
  .delete("/:presetId", async (c) => {
    const { user, db } = await requireProfile(c);
    const deleted = await db
      .delete(schema.presets)
      .where(
        and(
          eq(schema.presets.id, c.req.param("presetId")),
          eq(schema.presets.userId, user.id),
        ),
      )
      .returning({ id: schema.presets.id });
    if (deleted.length === 0) notFound();
    return c.json({ message: "Preset deleted", data: null });
  });
